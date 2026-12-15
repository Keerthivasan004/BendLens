import { NextResponse } from 'next/server';
import ProjectAnalyzer from '@/lib/analyzer';
import ApiSpecSynthesizer from '@/lib/apiSpecSynthesizer';
import fs from 'fs';
import os from 'os';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  let extractDir = null;
  try {
    const body = await request.json();
    const { code, fileType = 'schema.sql', projectName = 'Pasted Schema' } = body;

    if (!code || !code.trim()) {
      return NextResponse.json({ success: false, error: 'No code or schema provided' }, { status: 400 });
    }

    const uploadsDir = path.join(os.tmpdir(), 'bendlens_temp_scans');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const scanId = `paste_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    extractDir = path.join(uploadsDir, scanId);
    fs.mkdirSync(extractDir, { recursive: true });

    let harSynthesis = null;
    if (code.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(code);
        if (ApiSpecSynthesizer.isHarPayload(parsed)) {
          harSynthesis = ApiSpecSynthesizer.synthesizeFromHar(parsed, projectName || 'pasted.har');
          if (harSynthesis.totalEndpoints === 0) {
            return NextResponse.json(
              { success: false, error: 'No API endpoints were found in the pasted HAR JSON.' },
              { status: 400 }
            );
          }
          fs.writeFileSync(path.join(extractDir, 'openapi.json'), JSON.stringify(harSynthesis.openApiSpec), 'utf-8');
          if (harSynthesis.sqlSchema) {
            fs.writeFileSync(path.join(extractDir, 'schema.sql'), harSynthesis.sqlSchema, 'utf-8');
          }
        }
      } catch { }
    }

    if (!harSynthesis) {
      const targetFilePath = path.join(extractDir, fileType);
      fs.writeFileSync(targetFilePath, code, 'utf-8');
    }

    // Run analyzer - always fresh, no caching
    const result = await ProjectAnalyzer.analyzeAsync(extractDir);
    if (harSynthesis) {
      result.projectName = harSynthesis.projectName || projectName;
      result.projectPath = harSynthesis.targetUrl || 'Pasted HAR Capture';
      result.targetUrl = harSynthesis.targetUrl || '';
      result.isUrlCrawl = true;
      result.openApiSpec = harSynthesis.openApiSpec;
      result.subdomains = harSynthesis.subdomains;
      result.liveSubdomains = harSynthesis.liveSubdomains;
      result.historicalSubdomains = harSynthesis.historicalSubdomains;
      result.subdomainStatusMap = harSynthesis.subdomainStatusMap;
      result.subdomainCounts = harSynthesis.subdomainCounts;
      result.scannedFilesCount = harSynthesis.totalEntriesScanned || 1;
      result.crawlerTelemetry = {
        targetUrl: harSynthesis.targetUrl || 'Pasted HAR Capture',
        crawlStatus: 'success',
        discoveryStrategy: 'har_traffic_capture',
        chunksCrawledCount: harSynthesis.totalEntriesScanned || 1,
        totalEndpointsCount: harSynthesis.totalEndpoints,
        normalCrawlCount: harSynthesis.totalEndpoints,
        deepCrawlCount: harSynthesis.totalEndpoints,
        lazyLoadedEndpointsCount: 0,
        subdomains: harSynthesis.subdomains,
        liveSubdomains: harSynthesis.liveSubdomains,
        historicalSubdomains: harSynthesis.historicalSubdomains,
        subdomainStatusMap: harSynthesis.subdomainStatusMap,
        subdomainCounts: harSynthesis.subdomainCounts,
        backendDomains: harSynthesis.backendDomains,
        frameworksDetected: ['HAR Traffic Capture', ...harSynthesis.authModes],
        notice: `Extracted ${harSynthesis.totalEndpoints} authentic API operations across ${harSynthesis.subdomains.length} hosts from ${harSynthesis.totalEntriesScanned} HAR entries locally in memory (credentials redacted).`
      };
      if (result.personas?.developer) {
        result.personas.developer.crawlerTelemetry = result.crawlerTelemetry;
      }
      if (!result.endpoints || result.endpoints.length === 0) {
        result.endpoints = result.code?.endpoints || [];
      }
    } else {
      result.projectName = projectName;
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error('Paste Code Analysis Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to analyze pasted code' },
      { status: 500 }
    );
  } finally {
    if (extractDir) {
      try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch { }
    }
  }
}
