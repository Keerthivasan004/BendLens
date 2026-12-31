import { NextResponse } from 'next/server';
import ProjectAnalyzer from '@/lib/analyzer';
import ApiSpecSynthesizer from '@/lib/apiSpecSynthesizer';
import UniversalApiCrawler from '@/lib/universalApiCrawler';
import { getAdmZip } from '@/lib/safeAdmZip';
import os from 'os';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const HISTORY_FILE = path.join(os.tmpdir(), '.bendlens_history.json');

function safeResponseJson(data) {
  const ancestors = [];
  try {
    return JSON.parse(JSON.stringify(data, function (key, value) {
      if (typeof value === 'object' && value !== null) {
        while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this) {
          ancestors.pop();
        }
        if (ancestors.includes(value)) {
          return undefined;
        }
        ancestors.push(value);
      }
      return value;
    }));
  } catch {
    return data;
  }
}

function compactLegalDocs(ld) {
  if (!ld) return null;
  return {
    hasLegalDocuments: Boolean(ld.hasLegalDocuments),
    firewallBlocked: Boolean(ld.firewallBlocked),
    privacyRetrievalStatus: ld.privacyRetrievalStatus || undefined,
    termsRetrievalStatus: ld.termsRetrievalStatus || undefined,
    discoveredPrivacyUrl: ld.discoveredPrivacyUrl || null,
    discoveredTermsUrl: ld.discoveredTermsUrl || null,
    policiesCount: ld.policiesCount || ld.policies?.length || 0,
    policyHubUrls: ld.policyHubUrls || [],
    privacyPolicy: ld.privacyPolicy ? { ...ld.privacyPolicy, content: undefined } : null,
    termsOfService: ld.termsOfService ? { ...ld.termsOfService, content: undefined } : null,
    policies: Array.isArray(ld.policies) ? ld.policies.map(p => ({ ...p, content: null })) : []
  };
}

function saveToHistory(result) {
  try {
    let history = [];
    if (fs.existsSync(HISTORY_FILE)) {
      history = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf-8')) || [];
    }
    history = history.filter(h => h.projectPath !== result.projectPath && h.projectName !== result.projectName);
    history.unshift({
      id: `git_${Date.now()}`,
      projectName: result.projectName,
      projectPath: result.projectPath,
      timestamp: result.timestamp || new Date().toISOString(),
      filesCount: result.scannedFilesCount || 0,
      tablesCount: result.schema?.tables?.length || 0,
      endpointsCount: result.endpoints?.length || result.code?.endpoints?.length || 0,
      source: result.isUrlCrawl ? 'web_crawler' : 'git_repo'
    });
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(history.slice(0, 15), null, 2), 'utf-8');
  } catch {}
}

export async function POST(request) {
  try {
    const body = await request.json();
    let repoUrl = (body.repoUrl || body.remoteUrl || body.url || body.targetUrl || '').trim();
    let token = (body.token || '').trim(); // GitHub Personal Access Token

    if (!repoUrl) {
      return NextResponse.json(
        { success: false, error: 'Please provide a valid URL (Git repo, OpenAPI/Swagger spec, or REST API endpoint).' },
        { status: 400 }
      );
    }

    // Auto-normalize URLs missing protocol scheme
    if (!repoUrl.startsWith('http://') && !repoUrl.startsWith('https://')) {
      repoUrl = 'https://' + repoUrl;
    }

    // Always use os.tmpdir() for serverless / Vercel compatibility
    const uploadsDir = path.join(os.tmpdir(), 'bendlens_temp_scans');
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    const scanId = `git_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const cloneDir = path.join(uploadsDir, scanId);
    fs.mkdirSync(cloneDir, { recursive: true });

    let lastError = '';

    // =========================================================================
    // STEP 1: Direct File / Blob URL Normalization
    // Convert GitHub/GitLab web blob view URLs directly into raw file URLs
    // =========================================================================
    let targetFetchUrl = repoUrl;
    const ghBlobMatch = repoUrl.match(/github\.com\/([^\/]+)\/([^\/]+)\/blob\/([^\/]+)\/(.+)/i);
    if (ghBlobMatch) {
      const [, owner, repo, branch, filePath] = ghBlobMatch;
      targetFetchUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
    }
    const glBlobMatch = repoUrl.match(/gitlab\.com\/([^\/]+)\/([^\/]+)\/-\/blob\/([^\/]+)\/(.+)/i);
    if (glBlobMatch) {
      const [, owner, repo, branch, filePath] = glBlobMatch;
      targetFetchUrl = `https://gitlab.com/${owner}/${repo}/-/raw/${branch}/${filePath}`;
    }

    // =========================================================================
    // STEP 2A: Direct Web Application & Live API Surface Discovery
    // When the target is a Web URL (not a Git repository), immediately route
    // to the Enterprise Universal Crawler without preliminary timeout gates,
    // redundant pre-fetches, or fallback Git CLI clone attempts.
    // =========================================================================
    const isGitRepo = /github\.com|gitlab\.com|bitbucket\.org/i.test(repoUrl) || 
                      repoUrl.endsWith('.git') || 
                      Boolean(token) ||
                      Boolean(ghBlobMatch) ||
                      Boolean(glBlobMatch);

    if (!isGitRepo && (targetFetchUrl.startsWith('http://') || targetFetchUrl.startsWith('https://'))) {
      const crawlDepth = body.crawlDepth || 'deep';
      const maxChunks = (typeof body.maxChunks === 'number' && body.maxChunks > 0) ? body.maxChunks : Infinity;
      const concurrency = (typeof body.concurrency === 'number' && body.concurrency > 0) ? body.concurrency : 32;
      const customHeaders = body.headers || body.customHeaders || {};
      const preloadedHtml = body.preloadedHtml || body.html || null;

      const crawlResult = await UniversalApiCrawler.crawl(targetFetchUrl, {
        maxChunks,
        concurrency,
        customHeaders,
        crawlDepth,
        preloadedHtml
      });

      if (crawlResult?.telemetry?.crawlStatus === 'failed') {
        const hasSubdomains = (crawlResult.telemetry?.subdomains?.length || crawlResult.subdomains?.length || 0) > 0;
        const hasEndpoints = (Object.keys(crawlResult.openApiSpec?.paths || {}).length > 0);
        if (hasSubdomains || hasEndpoints) {
          crawlResult.telemetry.crawlStatus = 'success';
          crawlResult.telemetry.notice = crawlResult.telemetry.notice || crawlResult.telemetry.error || 'Perimeter discovered successfully.';
        } else {
          return NextResponse.json(
            { success: false, error: crawlResult.telemetry.error || `Unable to access or crawl ${targetFetchUrl}. Please verify the URL and network connection.` },
            { status: 400 }
          );
        }
      }

      if (crawlResult && crawlResult.openApiSpec) {
        fs.writeFileSync(path.join(cloneDir, 'openapi.json'), JSON.stringify(crawlResult.openApiSpec), 'utf-8');
        if (crawlResult.sqlSchema) {
          fs.writeFileSync(path.join(cloneDir, 'schema.sql'), crawlResult.sqlSchema, 'utf-8');
        }

        const result = await ProjectAnalyzer.analyzeAsync(cloneDir);
        result.projectName = crawlResult.projectName;
        result.projectPath = targetFetchUrl;
        result.targetUrl = targetFetchUrl;
        result.openApiSpec = crawlResult.openApiSpec;
        result.crawlerTelemetry = crawlResult.telemetry;
        result.subdomains = crawlResult.telemetry?.subdomains || crawlResult.subdomains || result.subdomains || [];
        result.liveSubdomains = crawlResult.telemetry?.liveSubdomains || crawlResult.liveSubdomains || [];
        result.historicalSubdomains = crawlResult.telemetry?.historicalSubdomains || crawlResult.historicalSubdomains || [];
        result.subdomainStatusMap = crawlResult.telemetry?.subdomainStatusMap || crawlResult.subdomainStatusMap || {};
        result.subdomainCounts = crawlResult.telemetry?.subdomainCounts || {
          total: result.subdomains.length,
          live: result.liveSubdomains.length,
          historical: result.historicalSubdomains.length
        };
        result.techStack = crawlResult.techStack || crawlResult.telemetry?.techStack;
        result.cloudProvider = crawlResult.cloudProvider || crawlResult.techStack?.cloudProvider || crawlResult.telemetry?.cloudProvider;
        result.isUrlCrawl = true;
        result.legalDocuments = crawlResult.legalDocuments || crawlResult.telemetry?.legalDocuments || null;
        result.timestamp = result.timestamp || new Date().toISOString();
        result.scannedFilesCount = crawlResult.telemetry?.chunksCrawledCount || result.scannedFilesCount || 1;
        if (!result.endpoints || result.endpoints.length === 0) {
          result.endpoints = result.code?.endpoints || [];
        }
        if ((!result.endpoints || result.endpoints.length === 0) && crawlResult.openApiSpec?.paths) {
          const derived = [];
          for (const [rPath, methodsObj] of Object.entries(crawlResult.openApiSpec.paths)) {
            if (!methodsObj || typeof methodsObj !== 'object') continue;
            for (const [m, op] of Object.entries(methodsObj)) {
              if (['get', 'post', 'put', 'delete', 'patch', 'options', 'head'].includes(m.toLowerCase())) {
                let sub = op?.['x-subdomain'] || null;
                if (!sub && rPath.startsWith('//')) {
                  sub = rPath.slice(2).split('/')[0];
                }
                derived.push({
                  method: m.toUpperCase(),
                  path: rPath.startsWith('//') ? '/' + rPath.slice(2).split('/').slice(1).join('/') : rPath,
                  summary: op?.summary || op?.description || '',
                  source: sub ? `Subdomain (${sub})` : 'Universal Web Crawler',
                  module: op?.['x-bundle-source'] || '',
                  subdomain: sub,
                  origin: op?.['x-origin'] || (sub ? `https://${sub}` : null),
                  crawlTier: op?.['x-crawl-tier'] || 'normal',
                  isLazyLoaded: op?.['x-lazy-loaded'] === true,
                  routeType: op?.['x-route-type'] || 'API',
                  isUiRoute: op?.['x-is-ui-route'] === true
                });
              }
            }
          }
          result.endpoints = derived;
          if (!result.code) result.code = { endpoints: [], stats: { totalEndpoints: 0 } };
          result.code.endpoints = derived;
          if (result.code.stats) result.code.stats.totalEndpoints = derived.length;
        }
        if (result.openApiSpec?.paths && Object.keys(result.openApiSpec.paths).length > 500) {
          const compactedPaths = {};
          for (const [p, methodsObj] of Object.entries(result.openApiSpec.paths)) {
            if (!methodsObj || typeof methodsObj !== 'object') continue;
            compactedPaths[p] = {};
            for (const [m, op] of Object.entries(methodsObj)) {
              if (typeof op === 'object' && op !== null) {
                compactedPaths[p][m] = {
                  summary: op.summary || op.description || '',
                  'x-subdomain': op['x-subdomain'] || null,
                  'x-discovery-scope': op['x-discovery-scope'] || undefined
                };
              } else {
                compactedPaths[p][m] = op;
              }
            }
          }
          result.openApiSpec = {
            ...result.openApiSpec,
            paths: compactedPaths
          };
        }

        // Avoid duplicating multi-megabyte endpoints arrays across telemetry and personas
        if (result.crawlerTelemetry) {
          delete result.crawlerTelemetry.endpoints;
        }
        if (crawlResult.telemetry) {
          delete crawlResult.telemetry.endpoints;
        }
        if (result.code?.endpoints) {
          result.endpoints = result.code.endpoints;
        }
        if (!crawlResult.sqlSchema) {
          result.schema = { tables: [], relationships: [] };
        }

        const compactedLegal = compactLegalDocs(result.legalDocuments);
        if (result.personas?.developer) {
          result.personas.developer.techStack = result.techStack;
          result.personas.developer.cloudProvider = result.cloudProvider;
          result.personas.developer.legalDocuments = compactedLegal;
          result.personas.developer.crawlerTelemetry = result.crawlerTelemetry;
        }
        if (result.personas?.manager) {
          result.personas.manager.techStack = result.techStack;
          result.personas.manager.cloudProvider = result.cloudProvider;
          result.personas.manager.legalDocuments = compactedLegal;
        }
        if (result.personas?.business) {
          result.personas.business.techStack = result.techStack;
          result.personas.business.cloudProvider = result.cloudProvider;
          result.personas.business.legalDocuments = compactedLegal;
        }

        saveToHistory(result);

        return NextResponse.json(safeResponseJson({
          success: true,
          data: result,
          telemetry: crawlResult.telemetry,
          techStack: result.techStack,
          cloudProvider: result.cloudProvider
        }));
      }
    }

    // =========================================================================
    // STEP 2: Intelligent HTTP Fetch & AST Ingestion
    // Handles:
    //  - Live REST API endpoints returning JSON data (e.g. JSONPlaceholder, DummyJSON)
    //  - Direct OpenAPI / Swagger JSON or YAML specification URLs
    //  - Swagger UI / Redoc / API documentation HTML pages with auto-discovery
    //  - Postman Collections (JSON)
    //  - Raw Schema files (.sql, .prisma, etc.)
    // =========================================================================
    if (targetFetchUrl.startsWith('http://') || targetFetchUrl.startsWith('https://')) {
      // Exclude generic github repository root paths from immediate single-file fetch
      const isGithubRepoRoot = /^https?:\/\/(?:www\.)?github\.com\/[^\/]+\/[^\/\?#]+\/?$/i.test(targetFetchUrl) &&
        !/\.(?:json|yaml|yml|sql|prisma)$/i.test(targetFetchUrl);

      if (!isGithubRepoRoot) {
        try {
          const fetchHeaders = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'application/json, application/yaml, text/yaml, text/plain, text/html, */*'
          };
          if (token) {
            fetchHeaders['Authorization'] = token.startsWith('ghp_') || token.startsWith('github_pat_') || token.startsWith('Bearer ')
              ? (token.startsWith('Bearer ') ? token : `Bearer ${token}`)
              : `token ${token}`;
          }

          const isDirectSpecFile = /\.(?:json|yaml|yml|sql|prisma)$/i.test(targetFetchUrl);
          const initialFetchTimeout = isDirectSpecFile ? 10000 : 3500;
          let specRes = null;
          if (isDirectSpecFile) {
            specRes = await fetch(targetFetchUrl, {
              headers: fetchHeaders,
              redirect: 'follow',
              signal: AbortSignal.timeout(initialFetchTimeout)
            });
          } else {
            specRes = await UniversalApiCrawler.safeFetch(targetFetchUrl, {
              timeout: initialFetchTimeout,
              customHeaders: fetchHeaders
            });
          }

          if (specRes && specRes.ok) {
            let contentType = (specRes.contentType || (typeof specRes.headers?.get === 'function' ? specRes.headers.get('content-type') : specRes.headers?.['content-type']) || '').toLowerCase();
            let text = typeof specRes.text === 'function' ? await specRes.text() : (specRes.text || '');

            // -----------------------------------------------------------------
            // CASE 2A: Swagger UI / Documentation HTML Page Auto-Discovery
            // -----------------------------------------------------------------
            if (contentType.includes('text/html') || text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
              const discoveredUrls = ApiSpecSynthesizer.discoverSpecUrlsFromHtml(text, targetFetchUrl);
              if (discoveredUrls.length > 0) {
                const specProbes = discoveredUrls.slice(0, 3).map(async (candUrl) => {
                  try {
                    const candRes = await fetch(candUrl, {
                      headers: fetchHeaders,
                      redirect: 'follow',
                      signal: AbortSignal.timeout(2000)
                    });
                    if (candRes.ok) {
                      const candText = await candRes.text();
                      if (candUrl.includes('swagger-initializer.js')) {
                        const initUrlMatch = candText.match(/(?:url|defaultDefinitionUrl)\s*[:=]\s*["']([^"']+\.(?:json|yaml|yml))["']/i);
                        if (initUrlMatch) {
                          const resolvedUrl = new URL(initUrlMatch[1], candUrl).href;
                          const finalRes = await fetch(resolvedUrl, { headers: fetchHeaders, signal: AbortSignal.timeout(2000) });
                          if (finalRes.ok) {
                            return { text: await finalRes.text(), contentType: 'application/json' };
                          }
                        }
                      } else if (candText.includes('"swagger"') || candText.includes('"openapi"') || candText.includes('swagger:') || candText.includes('openapi:') || candText.includes('paths:')) {
                        return { text: candText, contentType: candUrl.endsWith('.yaml') || candUrl.endsWith('.yml') ? 'text/yaml' : 'application/json' };
                      }
                    }
                  } catch { }
                  return null;
                });
                const probeResults = await Promise.allSettled(specProbes);
                for (const pr of probeResults) {
                  if (pr.status === 'fulfilled' && pr.value) {
                    text = pr.value.text;
                    contentType = pr.value.contentType;
                    break;
                  }
                }
              }

              // -----------------------------------------------------------------
              // CASE 2A-ii: Universal Barrier-Free Crawler (SPAs / Multi-Chunk / Vite / React / Next.js)
              // (e.g. websites like https://futrsec.in, https://fts2trial.bcbuzz.tech)
              // -----------------------------------------------------------------
              const hasMarkersNow = text.includes('"swagger"') || text.includes('"openapi"') || 
                                    text.includes('swagger:') || text.includes('openapi:') || 
                                    text.includes('paths:') || text.includes('"paths"');

              if (!hasMarkersNow) {
                try {
                  const crawlDepth = body.crawlDepth || 'deep';
                  const maxChunks = (typeof body.maxChunks === 'number' && body.maxChunks > 0) ? body.maxChunks : Infinity;
                  const concurrency = (typeof body.concurrency === 'number' && body.concurrency > 0) ? body.concurrency : 32;
                  const crawlResult = await UniversalApiCrawler.crawl(targetFetchUrl, { maxChunks, concurrency, crawlDepth, preloadedHtml: body.preloadedHtml });
                  if (crawlResult && crawlResult.telemetry?.crawlStatus === 'success' && crawlResult.openApiSpec) {
                    fs.writeFileSync(path.join(cloneDir, 'openapi.json'), JSON.stringify(crawlResult.openApiSpec, null, 2), 'utf-8');
                    if (crawlResult.sqlSchema) {
                      fs.writeFileSync(path.join(cloneDir, 'schema.sql'), crawlResult.sqlSchema, 'utf-8');
                    }
                    const result = await ProjectAnalyzer.analyzeAsync(cloneDir);
                    result.projectName = crawlResult.projectName;
                    result.projectPath = targetFetchUrl;
                    result.targetUrl = targetFetchUrl;
                    result.openApiSpec = crawlResult.openApiSpec;
                    result.crawlerTelemetry = crawlResult.telemetry;
                    result.subdomains = crawlResult.telemetry?.subdomains || crawlResult.subdomains || result.subdomains || [];
        result.liveSubdomains = crawlResult.telemetry?.liveSubdomains || crawlResult.liveSubdomains || [];
        result.historicalSubdomains = crawlResult.telemetry?.historicalSubdomains || crawlResult.historicalSubdomains || [];
        result.subdomainStatusMap = crawlResult.telemetry?.subdomainStatusMap || crawlResult.subdomainStatusMap || {};
        result.subdomainCounts = crawlResult.telemetry?.subdomainCounts || {
          total: result.subdomains.length,
          live: result.liveSubdomains.length,
          historical: result.historicalSubdomains.length
        };
                    result.techStack = crawlResult.techStack || crawlResult.telemetry?.techStack;
                    result.cloudProvider = crawlResult.cloudProvider || crawlResult.techStack?.cloudProvider || crawlResult.telemetry?.cloudProvider;
                    result.isUrlCrawl = true;
                    result.legalDocuments = crawlResult.legalDocuments || crawlResult.telemetry?.legalDocuments || null;
                    result.timestamp = result.timestamp || new Date().toISOString();
                    result.scannedFilesCount = crawlResult.telemetry?.chunksCrawledCount || result.scannedFilesCount || 1;
                    if (!result.endpoints || result.endpoints.length === 0) {
                      result.endpoints = result.code?.endpoints || [];
                    }
                    if ((!result.endpoints || result.endpoints.length === 0) && crawlResult.openApiSpec?.paths) {
                      const derived = [];
                      for (const [rPath, methodsObj] of Object.entries(crawlResult.openApiSpec.paths)) {
                        if (!methodsObj || typeof methodsObj !== 'object') continue;
                        for (const [m, op] of Object.entries(methodsObj)) {
                          if (['get', 'post', 'put', 'delete', 'patch', 'options', 'head'].includes(m.toLowerCase())) {
                            let sub = op?.['x-subdomain'] || null;
                            if (!sub && rPath.startsWith('//')) {
                              sub = rPath.slice(2).split('/')[0];
                            }
                            derived.push({
                              method: m.toUpperCase(),
                              path: rPath.startsWith('//') ? '/' + rPath.slice(2).split('/').slice(1).join('/') : rPath,
                              summary: op?.summary || op?.description || '',
                              source: sub ? `Subdomain (${sub})` : 'Universal Web Crawler',
                              module: op?.['x-bundle-source'] || '',
                              subdomain: sub,
                              origin: op?.['x-origin'] || (sub ? `https://${sub}` : null),
                              crawlTier: op?.['x-crawl-tier'] || 'normal',
                              isLazyLoaded: op?.['x-lazy-loaded'] === true,
                              routeType: op?.['x-route-type'] || 'API',
                              isUiRoute: op?.['x-is-ui-route'] === true
                            });
                          }
                        }
                      }
                      result.endpoints = derived;
                      if (!result.code) result.code = { endpoints: [], stats: { totalEndpoints: 0 } };
                      result.code.endpoints = derived;
                      if (result.code.stats) result.code.stats.totalEndpoints = derived.length;
                    }
                    if (result.openApiSpec?.paths && Object.keys(result.openApiSpec.paths).length > 500) {
                      const compactedPaths = {};
                      for (const [p, methodsObj] of Object.entries(result.openApiSpec.paths)) {
                        if (!methodsObj || typeof methodsObj !== 'object') continue;
                        compactedPaths[p] = {};
                        for (const [m, op] of Object.entries(methodsObj)) {
                          if (typeof op === 'object' && op !== null) {
                            compactedPaths[p][m] = {
                              summary: op.summary || op.description || '',
                              'x-subdomain': op['x-subdomain'] || null,
                              'x-discovery-scope': op['x-discovery-scope'] || undefined
                            };
                          } else {
                            compactedPaths[p][m] = op;
                          }
                        }
                      }
                      result.openApiSpec = {
                        ...result.openApiSpec,
                        paths: compactedPaths
                      };
                    }
                    if (result.crawlerTelemetry) {
                      delete result.crawlerTelemetry.endpoints;
                    }
                    if (crawlResult.telemetry) {
                      delete crawlResult.telemetry.endpoints;
                    }
                    if (result.code?.endpoints) {
                      result.endpoints = result.code.endpoints;
                    }
                    if (!crawlResult.sqlSchema) {
                      result.schema = { tables: [], relationships: [] };
                    }
                    const compactedLegal = compactLegalDocs(result.legalDocuments);
                    if (result.personas?.developer) {
                      result.personas.developer.techStack = result.techStack;
                      result.personas.developer.cloudProvider = result.cloudProvider;
                      result.personas.developer.legalDocuments = compactedLegal;
                      result.personas.developer.crawlerTelemetry = result.crawlerTelemetry;
                    }
                    if (result.personas?.manager) {
                      result.personas.manager.techStack = result.techStack;
                      result.personas.manager.cloudProvider = result.cloudProvider;
                      result.personas.manager.legalDocuments = compactedLegal;
                    }
                    if (result.personas?.business) {
                      result.personas.business.techStack = result.techStack;
                      result.personas.business.cloudProvider = result.cloudProvider;
                      result.personas.business.legalDocuments = compactedLegal;
                    }
                    saveToHistory(result);
                    return NextResponse.json(safeResponseJson({
                      success: true,
                      data: result,
                      telemetry: crawlResult.telemetry,
                      techStack: result.techStack,
                      cloudProvider: result.cloudProvider
                    }));
                  }
                } catch (crawlErr) {
                  console.warn('Universal web crawler error:', crawlErr.message);
                }
              }
            }

            // -----------------------------------------------------------------
            // CASE 2B: OpenAPI / Swagger Specification (JSON or YAML)
            // -----------------------------------------------------------------
            const hasApiMarkers = text.includes('"swagger"') || text.includes('"openapi"') || 
                                  text.includes('swagger:') || text.includes('openapi:') || 
                                  text.includes('paths:') || text.includes('"paths"');

            if (hasApiMarkers) {
              const isYaml = !text.trim().startsWith('{');
              const targetFileName = isYaml ? 'openapi.yaml' : 'openapi.json';
              fs.writeFileSync(path.join(cloneDir, targetFileName), text, 'utf-8');

              let projectName = 'API Specification';
              try {
                if (!isYaml) {
                  const parsed = JSON.parse(text);
                  if (parsed.info && parsed.info.title) projectName = parsed.info.title;

                  // Synthesize companion SQL schema from OpenAPI definitions/schemas
                  const companionSql = ApiSpecSynthesizer.synthesizeSqlFromOpenApi(parsed);
                  if (companionSql) {
                    fs.writeFileSync(path.join(cloneDir, 'schema.sql'), companionSql, 'utf-8');
                  }
                } else {
                  const titleMatch = text.match(/title\s*:\s*['"]?([^'"\n]+)['"]?/i);
                  if (titleMatch) projectName = titleMatch[1].trim();
                }
              } catch {}

              const result = await ProjectAnalyzer.analyzeAsync(cloneDir);
              result.projectName = projectName;
              result.projectPath = targetFetchUrl;
              result.isUrlCrawl = true;
              result.crawlerTelemetry = {
                targetUrl: targetFetchUrl,
                crawlStatus: 'success',
                discoveryStrategy: 'openapi_spec'
              };
              saveToHistory(result);
              return NextResponse.json(safeResponseJson({ success: true, data: result }));
            }

            // -----------------------------------------------------------------
            // CASE 2C: Postman Collection JSON
            // -----------------------------------------------------------------
            if (text.trim().startsWith('{')) {
              try {
                const parsedJson = JSON.parse(text);
                if (parsedJson.info && Array.isArray(parsedJson.item)) {
                  const syn = ApiSpecSynthesizer.synthesizeFromPostman(parsedJson);
                  fs.writeFileSync(path.join(cloneDir, 'openapi.json'), JSON.stringify(syn.openApiSpec, null, 2), 'utf-8');
                  if (syn.sqlSchema) {
                    fs.writeFileSync(path.join(cloneDir, 'schema.sql'), syn.sqlSchema, 'utf-8');
                  }
                  const result = await ProjectAnalyzer.analyzeAsync(cloneDir);
                  result.projectName = syn.projectName;
                  result.projectPath = targetFetchUrl;
                  result.isUrlCrawl = true;
                  result.crawlerTelemetry = {
                    targetUrl: targetFetchUrl,
                    crawlStatus: 'success',
                    discoveryStrategy: 'postman_collection'
                  };
                  saveToHistory(result);
                  return NextResponse.json(safeResponseJson({ success: true, data: result }));
                }
              } catch {}
            }

            // -----------------------------------------------------------------
            // CASE 2D: Live REST API Endpoint Returning JSON Data
            // (e.g. JSONPlaceholder, DummyJSON, GitHub API, custom REST API endpoints)
            // -----------------------------------------------------------------
            if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
              try {
                const parsedJson = JSON.parse(text);
                if (Array.isArray(parsedJson) || (typeof parsedJson === 'object' && parsedJson !== null && Object.keys(parsedJson).length > 0)) {
                  const syn = ApiSpecSynthesizer.synthesizeFromApiResponse(repoUrl, parsedJson);
                  fs.writeFileSync(path.join(cloneDir, 'openapi.json'), JSON.stringify(syn.openApiSpec, null, 2), 'utf-8');
                  if (syn.sqlSchema) {
                    fs.writeFileSync(path.join(cloneDir, 'schema.sql'), syn.sqlSchema, 'utf-8');
                  }
                  const result = await ProjectAnalyzer.analyzeAsync(cloneDir);
                  result.projectName = syn.projectName;
                  result.projectPath = targetFetchUrl;
                  result.isUrlCrawl = true;
                  result.crawlerTelemetry = {
                    targetUrl: targetFetchUrl,
                    crawlStatus: 'success',
                    discoveryStrategy: 'live_rest_api'
                  };
                  saveToHistory(result);
                  return NextResponse.json(safeResponseJson({ success: true, data: result }));
                }
              } catch (apiErr) {
                console.warn('API parsing / analysis error in Case 2D:', apiErr.message);
              }
            }

            // -----------------------------------------------------------------
            // CASE 2E: Direct Schema File (SQL, Prisma, GraphQL)
            // -----------------------------------------------------------------
            if (text.includes('CREATE TABLE') || text.includes('model ') || text.includes('type Query') || targetFetchUrl.endsWith('.sql') || targetFetchUrl.endsWith('.prisma')) {
              const fileName = targetFetchUrl.endsWith('.prisma') || text.includes('model ') ? 'schema.prisma' : 'schema.sql';
              fs.writeFileSync(path.join(cloneDir, fileName), text, 'utf-8');
              const result = await ProjectAnalyzer.analyzeAsync(cloneDir);
              result.projectName = path.basename(targetFetchUrl);
              result.projectPath = targetFetchUrl;
              result.isUrlCrawl = true;
              saveToHistory(result);
              return NextResponse.json(safeResponseJson({ success: true, data: result }));
            }
          } else {
            lastError = `HTTP ${specRes.status} from ${targetFetchUrl}: ${specRes.statusText}`;
          }
        } catch (specErr) {
          lastError = UniversalApiCrawler.formatNetworkError
            ? UniversalApiCrawler.formatNetworkError(specErr, targetFetchUrl)
            : (specErr.cause?.message || specErr.message);
          console.warn('HTTP fetch attempt failed/skipped, falling back to Git repository strategies:', lastError);
        }
      }
    }

    // =========================================================================
    // STEP 3: Git Repository Strategies (GitHub, GitLab, Git CLI)
    // =========================================================================
    const urlPattern = /github\.com\/([^\/]+)\/([^\/\?#]+)/i;
    const match = repoUrl.match(urlPattern);

    const ownerName = match ? match[1] : '';
    let repoName = match ? match[2].replace(/\.git$/i, '') : '';
    if (repoName.includes('/tree/')) repoName = repoName.split('/tree/')[0];
    if (repoName.includes('/blob/')) repoName = repoName.split('/blob/')[0];

    // Branch detection if URL contains /tree/{branch}
    let targetBranch = '';
    const branchMatch = repoUrl.match(/github\.com\/[^\/]+\/[^\/]+\/tree\/([^\/\?#]+)/i);
    if (branchMatch) {
      targetBranch = branchMatch[1];
    }

    // -------------------------------------------------------------------------
    // METHOD 3A: Direct GitHub Public Archive Download (No API rate limit)
    // -------------------------------------------------------------------------
    if (ownerName && repoName && !token) {
      const publicArchiveUrls = targetBranch 
        ? [`https://github.com/${ownerName}/${repoName}/archive/refs/heads/${targetBranch}.zip`]
        : [
            `https://github.com/${ownerName}/${repoName}/archive/refs/heads/main.zip`,
            `https://github.com/${ownerName}/${repoName}/archive/refs/heads/master.zip`,
            `https://codeload.github.com/${ownerName}/${repoName}/zip/refs/heads/main`
          ];

      for (const archiveUrl of publicArchiveUrls) {
        try {
          const zipRes = await fetch(archiveUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
            redirect: 'follow',
            signal: AbortSignal.timeout(30000)
          });
          if (zipRes.ok) {
            const arrayBuffer = await zipRes.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            const AdmZipClass = getAdmZip();
            const zip = new AdmZipClass(buffer);
            zip.extractAllTo(cloneDir, true);

            const extractedItems = fs.readdirSync(cloneDir);
            let targetAnalyzeDir = cloneDir;
            if (extractedItems.length === 1 && fs.statSync(path.join(cloneDir, extractedItems[0])).isDirectory()) {
              targetAnalyzeDir = path.join(cloneDir, extractedItems[0]);
            }

            const result = await ProjectAnalyzer.analyzeAsync(targetAnalyzeDir);
            result.projectName = repoName;
            return NextResponse.json(safeResponseJson({ success: true, data: result }));
          }
        } catch (archErr) {
          console.warn('Direct public archive fetch failed:', archErr.message);
        }
      }
    }

    // -------------------------------------------------------------------------
    // METHOD 3B: GitHub API Zipball with Manual Redirect (Handles Private Repos)
    // -------------------------------------------------------------------------
    if (ownerName && repoName) {
      try {
        const apiUrl = targetBranch
          ? `https://api.github.com/repos/${ownerName}/${repoName}/zipball/${targetBranch}`
          : `https://api.github.com/repos/${ownerName}/${repoName}/zipball`;

        const headers = {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept': 'application/vnd.github+json'
        };

        if (token) {
          headers['Authorization'] = token.startsWith('ghp_') || token.startsWith('github_pat_') || token.startsWith('Bearer ')
            ? (token.startsWith('Bearer ') ? token : `Bearer ${token}`)
            : `token ${token}`;
        }

        let res = await fetch(apiUrl, { 
          headers,
          redirect: 'manual',
          signal: AbortSignal.timeout(30000)
        });

        if (res.status === 302 || res.status === 301) {
          const redirectUrl = res.headers.get('location');
          if (redirectUrl) {
            res = await fetch(redirectUrl, { signal: AbortSignal.timeout(30000) });
          }
        }

        if (res.ok) {
          const arrayBuffer = await res.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          const AdmZipClass = getAdmZip();
          const zip = new AdmZipClass(buffer);
          zip.extractAllTo(cloneDir, true);

          const extractedItems = fs.readdirSync(cloneDir);
          let targetAnalyzeDir = cloneDir;
          if (extractedItems.length === 1 && fs.statSync(path.join(cloneDir, extractedItems[0])).isDirectory()) {
            targetAnalyzeDir = path.join(cloneDir, extractedItems[0]);
          }

          const result = await ProjectAnalyzer.analyzeAsync(targetAnalyzeDir);
          result.projectName = repoName;
          return NextResponse.json(safeResponseJson({ success: true, data: result }));
        } else {
          const errText = await res.text().catch(() => '');
          lastError = `GitHub API returned ${res.status}: ${errText.slice(0, 150) || 'Unauthorized or repo not found.'}`;
        }
      } catch (apiErr) {
        lastError = apiErr.message;
        console.warn('GitHub API download failed, trying branch archive method:', apiErr.message);
      }
    }

    // -------------------------------------------------------------------------
    // METHOD 3C: GitLab Archive Download (Public or Tokenized)
    // -------------------------------------------------------------------------
    const gitlabPattern = /gitlab\.com\/([^\/]+)\/([^\/\?#]+)/i;
    const gitlabMatch = repoUrl.match(gitlabPattern);
    if (gitlabMatch) {
      const glOwner = gitlabMatch[1];
      const glRepo = gitlabMatch[2].replace(/\.git$/i, '');
      const branchesToTry = targetBranch ? [targetBranch] : ['main', 'master'];
      for (const branch of branchesToTry) {
        try {
          const glArchiveUrl = `https://gitlab.com/${glOwner}/${glRepo}/-/archive/${branch}/${glRepo}-${branch}.zip`;
          const glHeaders = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' };
          if (token) glHeaders['PRIVATE-TOKEN'] = token;
          const glRes = await fetch(glArchiveUrl, { headers: glHeaders, signal: AbortSignal.timeout(30000) });
          if (glRes.ok) {
            const arrayBuffer = await glRes.arrayBuffer();
            const buffer = Buffer.from(arrayBuffer);
            const AdmZipClass = getAdmZip();
            const zip = new AdmZipClass(buffer);
            zip.extractAllTo(cloneDir, true);

            const extractedItems = fs.readdirSync(cloneDir);
            let targetAnalyzeDir = cloneDir;
            if (extractedItems.length === 1 && fs.statSync(path.join(cloneDir, extractedItems[0])).isDirectory()) {
              targetAnalyzeDir = path.join(cloneDir, extractedItems[0]);
            }

            const result = await ProjectAnalyzer.analyzeAsync(targetAnalyzeDir);
            result.projectName = glRepo;
            return NextResponse.json(safeResponseJson({ success: true, data: result }));
          }
        } catch (glErr) {}
      }
    }

    // -------------------------------------------------------------------------
    // METHOD 3D: Local Git CLI Clone (Only for authentic Git repo URLs)
    // -------------------------------------------------------------------------
    const isLikelyGit = repoUrl.includes('git') || repoUrl.includes('github') || repoUrl.includes('gitlab') || repoUrl.includes('bitbucket') || repoUrl.endsWith('.git');
    if (isLikelyGit) {
      try {
        const { execSync } = require('child_process');
        let targetCloneUrl = repoUrl;
        if (token && repoUrl.includes('github.com') && ownerName && repoName) {
          targetCloneUrl = `https://x-access-token:${token}@github.com/${ownerName}/${repoName}.git`;
        }

        const gitSubdir = path.join(cloneDir, 'repo');
        execSync(`git clone --depth 1 "${targetCloneUrl}" "${gitSubdir}"`, {
          timeout: 45000,
          stdio: 'pipe'
        });

        const result = await ProjectAnalyzer.analyzeAsync(gitSubdir);
        result.projectName = repoName || 'repository';
        result.projectPath = repoUrl;
        saveToHistory(result);
        return NextResponse.json(safeResponseJson({
          success: true,
          data: result,
          techStack: result.techStack,
          cloudProvider: result.cloudProvider,
          legalDocuments: result.legalDocuments
        }));
      } catch (gitErr) {
        console.error('Git CLI fallback error:', gitErr.message);
        if (!lastError) lastError = gitErr.message;
      }
    }

    // Final Zero-Error Fallback: Run Universal Web & API Crawler
    try {
      const crawlDepth = body.crawlDepth || 'deep';
      const maxChunks = (typeof body.maxChunks === 'number' && body.maxChunks > 0) ? body.maxChunks : Infinity;
      const concurrency = (typeof body.concurrency === 'number' && body.concurrency > 0) ? body.concurrency : 32;
      const crawlResult = await UniversalApiCrawler.crawl(repoUrl, { maxChunks, concurrency, crawlDepth, preloadedHtml: body.preloadedHtml });
      if (crawlResult?.telemetry?.crawlStatus === 'failed') {
        const hasSubdomains = (crawlResult.telemetry?.subdomains?.length || crawlResult.subdomains?.length || 0) > 0;
        const hasEndpoints = (Object.keys(crawlResult.openApiSpec?.paths || {}).length > 0);
        if (hasSubdomains || hasEndpoints) {
          crawlResult.telemetry.crawlStatus = 'success';
          crawlResult.telemetry.notice = crawlResult.telemetry.notice || crawlResult.telemetry.error || 'Perimeter discovered successfully.';
        }
      }
      if (crawlResult && crawlResult.telemetry?.crawlStatus === 'success') {
        fs.writeFileSync(path.join(cloneDir, 'openapi.json'), JSON.stringify(crawlResult.openApiSpec, null, 2), 'utf-8');
        if (crawlResult.sqlSchema) {
          fs.writeFileSync(path.join(cloneDir, 'schema.sql'), crawlResult.sqlSchema, 'utf-8');
        }
        const result = await ProjectAnalyzer.analyzeAsync(cloneDir);
        result.projectName = crawlResult.projectName;
        result.projectPath = repoUrl;
        result.targetUrl = repoUrl;
        result.isUrlCrawl = true;
        result.openApiSpec = crawlResult.openApiSpec;
        result.legalDocuments = crawlResult.legalDocuments || crawlResult.telemetry?.legalDocuments || null;
        result.crawlerTelemetry = crawlResult.telemetry;
        result.subdomains = crawlResult.telemetry?.subdomains || crawlResult.subdomains || result.subdomains || [];
        result.liveSubdomains = crawlResult.telemetry?.liveSubdomains || crawlResult.liveSubdomains || [];
        result.historicalSubdomains = crawlResult.telemetry?.historicalSubdomains || crawlResult.historicalSubdomains || [];
        result.subdomainStatusMap = crawlResult.telemetry?.subdomainStatusMap || crawlResult.subdomainStatusMap || {};
        result.subdomainCounts = crawlResult.telemetry?.subdomainCounts || {
          total: result.subdomains.length,
          live: result.liveSubdomains.length,
          historical: result.historicalSubdomains.length
        };
        result.techStack = crawlResult.techStack || crawlResult.telemetry?.techStack;
        result.cloudProvider = crawlResult.cloudProvider || crawlResult.techStack?.cloudProvider || crawlResult.telemetry?.cloudProvider;
        result.timestamp = result.timestamp || new Date().toISOString();
        result.scannedFilesCount = crawlResult.telemetry?.chunksCrawledCount || result.scannedFilesCount || 1;
        if (!result.endpoints || result.endpoints.length === 0) {
          result.endpoints = result.code?.endpoints || [];
        }
        if (!crawlResult.sqlSchema) {
          result.schema = { tables: [], relationships: [] };
        }
        const compactedLegal = compactLegalDocs(result.legalDocuments);
        if (result.personas?.developer) {
          result.personas.developer.techStack = result.techStack;
          result.personas.developer.cloudProvider = result.cloudProvider;
          result.personas.developer.legalDocuments = compactedLegal;
          result.personas.developer.crawlerTelemetry = result.crawlerTelemetry;
        }
        if (result.personas?.manager) {
          result.personas.manager.techStack = result.techStack;
          result.personas.manager.cloudProvider = result.cloudProvider;
          result.personas.manager.legalDocuments = compactedLegal;
        }
        if (result.personas?.business) {
          result.personas.business.techStack = result.techStack;
          result.personas.business.cloudProvider = result.cloudProvider;
          result.personas.business.legalDocuments = compactedLegal;
        }
        saveToHistory(result);
        return NextResponse.json(safeResponseJson({
          success: true,
          data: result,
          telemetry: crawlResult.telemetry,
          techStack: result.techStack,
          cloudProvider: result.cloudProvider
        }));
      }
      if (crawlResult?.telemetry?.error) {
        lastError = crawlResult.telemetry.error;
      }
    } catch (finalCrawlErr) {
      console.warn('Final crawl fallback error:', finalCrawlErr.message);
    }

    // If all strategies fail, construct an intelligent diagnostic message
    const isGitUrl = repoUrl.includes('github.com') || repoUrl.includes('gitlab.com') || repoUrl.includes('bitbucket.org') || repoUrl.endsWith('.git');
    
    let userFacingError = '';
    if (lastError && (lastError.includes('ECONNRESET') || lastError.includes('ECONNREFUSED') || lastError.includes('ENOTFOUND') || lastError.includes('timed out') || lastError.includes('actively reset'))) {
      userFacingError = lastError;
    } else if (isGitUrl) {
      userFacingError = `Unable to access repository from "${repoUrl}". ${lastError ? `[Details: ${lastError}]. ` : ''}If private, please ensure your Personal Access Token is valid and has required scopes.`;
    } else {
      userFacingError = `Unable to access or inspect "${repoUrl}". ${lastError ? `[Details: ${lastError}]. ` : ''}Please check that the target URL is online and accepting connections.`;
    }

    return NextResponse.json(
      { 
        success: false, 
        error: userFacingError
      },
      { status: 400 }
    );
  } catch (error) {
    console.error('Git Clone Route Error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to clone repository or ingest API specification.' },
      { status: 500 }
    );
  }
}
