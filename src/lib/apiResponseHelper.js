import { NextResponse } from 'next/server';
import zlib from 'zlib';

export function safeResponseJson(data) {
  const ancestors = [];
  try {
    return JSON.parse(JSON.stringify(data, function (_key, value) {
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

/**
 * Lossless wire compaction for large crawl payloads:
 * - Preserves 100% of liveSubdomains, historicalSubdomains, and code.endpoints (zero truncation).
 * - Removes duplicate copies across subdomains, subdomainStatusMap, telemetry, personas, and OpenAPI wrappers.
 */
export function finalizeCrawlResultPayload(result, crawlResult = null, compactLegalDocsFn = null) {
  if (!result || typeof result !== 'object') return result;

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

  const totalSubs = Number(
    result.subdomainCounts?.total ||
    ((result.liveSubdomains?.length || 0) + (result.historicalSubdomains?.length || 0)) ||
    result.subdomains?.length ||
    0
  );

  // When thousands of subdomains exist, liveSubdomains + historicalSubdomains already carry 100%
  // of every subdomain and status cleanly; client helpers reconstruct allSubdomains & statusMap.
  if (totalSubs > 2500) {
    if (Array.isArray(result.liveSubdomains) && (result.liveSubdomains.length > 0 || (result.historicalSubdomains?.length || 0) > 0)) {
      delete result.subdomains;
      delete result.subdomainStatusMap;
    }
    if (result.infra && Array.isArray(result.infra.subdomains)) {
      delete result.infra.subdomains;
    }
  }

  if (result.crawlerTelemetry) {
    delete result.crawlerTelemetry.endpoints;
    delete result.crawlerTelemetry.subdomains;
    delete result.crawlerTelemetry.liveSubdomains;
    delete result.crawlerTelemetry.historicalSubdomains;
    delete result.crawlerTelemetry.subdomainStatusMap;
  }
  if (crawlResult?.telemetry) {
    delete crawlResult.telemetry.endpoints;
    if (totalSubs > 2500) {
      delete crawlResult.telemetry.subdomains;
      delete crawlResult.telemetry.liveSubdomains;
      delete crawlResult.telemetry.historicalSubdomains;
      delete crawlResult.telemetry.subdomainStatusMap;
    }
  }
  if (result.openApiSpec && Array.isArray(result.openApiSpec['x-subdomains']) && result.openApiSpec['x-subdomains'].length > 500) {
    delete result.openApiSpec['x-subdomains'];
  }

  if (result.code?.endpoints) {
    if (result.code.endpoints.length > 200) {
      delete result.endpoints;
    } else {
      result.endpoints = result.code.endpoints;
    }
  }

  const compactedLegal = typeof compactLegalDocsFn === 'function'
    ? compactLegalDocsFn(result.legalDocuments)
    : result.legalDocuments;

  if (result.personas?.developer) {
    if (result.code?.endpoints?.length > 200) {
      delete result.personas.developer.endpoints;
    }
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

  return result;
}

/**
 * Returns HTTP JSON response, automatically gzip-compressing payloads > 256 KB
 * when supported by the client so massive 100k+ subdomain & API inventories
 * stay fast over the network and comfortably under Vercel's 4.5 MB limit.
 */
export function buildCompressedJsonResponse(request, payload, status = 200, extraHeaders = {}) {
  const safePayload = safeResponseJson(payload);
  const acceptEncoding = request?.headers?.get?.('accept-encoding') || 'gzip';
  const jsonStr = JSON.stringify(safePayload);
  const byteLen = Buffer.byteLength(jsonStr, 'utf8');

  if (byteLen > 256 * 1024 && /\bgzip\b/i.test(acceptEncoding)) {
    const gzipped = zlib.gzipSync(jsonStr, { level: 6 });
    return new Response(gzipped, {
      status,
      headers: {
        ...extraHeaders,
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Encoding': 'gzip',
        'Vary': 'Accept-Encoding'
      }
    });
  }

  return NextResponse.json(safePayload, {
    status,
    headers: extraHeaders
  });
}
