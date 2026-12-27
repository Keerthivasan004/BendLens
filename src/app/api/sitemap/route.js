import { NextResponse } from 'next/server';
import { fetchSitemap, extractSitemapFromHar, buildXmlSitemap } from '@/lib/sitemapFetcher';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const maxDuration = 60;

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate'
};

function parseBooleanParam(val, fallback = true) {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'boolean') return val;
  const s = String(val).trim().toLowerCase();
  if (s === 'false' || s === '0' || s === 'no') return false;
  if (s === 'true' || s === '1' || s === 'yes') return true;
  return fallback;
}

/**
 * Standalone Sitemap Discovery & Extraction API Route
 * Completely separate from /api/crawl, /api/git-clone, /api/analyze, and /api/legal.
 *
 * GET  /api/sitemap?url=https://example.com[&format=xml][&includeHtmlFallback=true]
 * POST /api/sitemap (JSON: { url, ... } or { har, fileName, includeCapturedHtmlLinks })
 * POST /api/sitemap (multipart/form-data: file=<capture.har>, includeCapturedHtmlLinks, maxUrls, format)
 */
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const targetUrl = searchParams.get('url') || searchParams.get('targetUrl') || '';
    if (!targetUrl.trim()) {
      return NextResponse.json(
        { success: false, error: 'Please provide a "url" query parameter.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const format = (searchParams.get('format') || 'json').toLowerCase();
    const maxChildSitemaps = searchParams.get('maxChildSitemaps');
    const maxUrls = searchParams.get('maxUrls');
    const maxFallbackPages = searchParams.get('maxFallbackPages');
    const includeHtmlFallback = parseBooleanParam(searchParams.get('includeHtmlFallback'), true);

    const result = await fetchSitemap(targetUrl, {
      maxChildSitemaps: maxChildSitemaps ? Number(maxChildSitemaps) : undefined,
      maxUrls: maxUrls ? Number(maxUrls) : undefined,
      maxFallbackPages: maxFallbackPages ? Number(maxFallbackPages) : undefined,
      includeHtmlFallback
    });

    if (format === 'xml') {
      const xml = buildXmlSitemap(result.urls);
      return new NextResponse(xml, {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Disposition': 'attachment; filename="sitemap.xml"'
        }
      });
    }

    return NextResponse.json(
      { success: result.status !== 'failed', data: result },
      { status: result.status === 'failed' ? 400 : 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    const isValidation = /valid url|only http|invalid url|invalid \.har/i.test(err?.message || '');
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch sitemap.' },
      { status: isValidation ? 400 : 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(request) {
  try {
    const contentType = String(request.headers.get('content-type') || '').toLowerCase();

    // Support direct .har file uploads (100% in-memory, zero disk writes)
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!file || typeof file === 'string' || typeof file.text !== 'function') {
        return NextResponse.json(
          { success: false, error: 'Please attach a valid .har file in the "file" field.' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const fileName = String(file.name || 'capture.har');
      const maxUploadBytes = 150 * 1024 * 1024; // 150 MB ceiling
      if (typeof file.size === 'number' && file.size > maxUploadBytes) {
        return NextResponse.json(
          { success: false, error: 'HAR file exceeds the 150MB safety limit.' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const rawText = await file.text();
      let harJson;
      try {
        harJson = JSON.parse(rawText);
      } catch {
        return NextResponse.json(
          { success: false, error: 'Invalid .har file: unable to parse JSON.' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const includeCapturedHtmlLinks = parseBooleanParam(formData.get('includeCapturedHtmlLinks'), true);
      const maxUrlsRaw = formData.get('maxUrls');
      const parsedMaxUrls = maxUrlsRaw !== null && maxUrlsRaw !== '' ? Number(maxUrlsRaw) : 0;
      const format = String(formData.get('format') || 'json').toLowerCase();

      const result = extractSitemapFromHar(harJson, fileName, {
        includeCapturedHtmlLinks,
        maxUrls: Number.isFinite(parsedMaxUrls) && parsedMaxUrls > 0 ? parsedMaxUrls : 0
      });

      if (format === 'xml') {
        const xml = buildXmlSitemap(result.urls);
        return new NextResponse(xml, {
          status: 200,
          headers: {
            ...NO_STORE_HEADERS,
            'Content-Type': 'application/xml; charset=utf-8',
            'Content-Disposition': 'attachment; filename="sitemap.xml"'
          }
        });
      }

      return NextResponse.json(
        { success: true, data: result },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const body = await request.json().catch(() => ({}));

    // Optional JSON HAR payload support
    if (body.har && typeof body.har === 'object') {
      const format = String(body.format || 'json').toLowerCase();
      const result = extractSitemapFromHar(body.har, String(body.fileName || 'capture.har'), {
        includeCapturedHtmlLinks: parseBooleanParam(body.includeCapturedHtmlLinks, true),
        maxUrls: body.maxUrls
      });

      if (format === 'xml') {
        const xml = buildXmlSitemap(result.urls);
        return new NextResponse(xml, {
          status: 200,
          headers: {
            ...NO_STORE_HEADERS,
            'Content-Type': 'application/xml; charset=utf-8',
            'Content-Disposition': 'attachment; filename="sitemap.xml"'
          }
        });
      }

      return NextResponse.json(
        { success: true, data: result },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const targetUrl = String(body.url || body.targetUrl || '').trim();
    if (!targetUrl) {
      return NextResponse.json(
        { success: false, error: 'Please provide a valid URL in the request body.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const format = String(body.format || 'json').toLowerCase();
    const wantsStream = body.stream === true || String(request.headers.get('accept') || '').includes('application/x-ndjson');

    // Live NDJSON streaming mode with chunked URL emission — handles 100,000+ URLs/sitemaps
    // without V8 JSON.stringify string-size limits, with real-time progress & abort propagation.
    if (wantsStream && format !== 'xml') {
      const encoder = new TextEncoder();
      // Dedicated AbortController wired ONLY to stream cancel() — avoids premature aborts
      // caused by request.signal firing after POST body consumption on Vercel/serverless proxies.
      const crawlAbort = new AbortController();
      let closed = false;

      const stream = new ReadableStream({
        async start(controller) {
          const send = (obj) => {
            if (closed) return;
            try {
              controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n'));
            } catch {
              closed = true;
              try { crawlAbort.abort(); } catch {}
            }
          };

          try {
            send({ type: 'progress', phase: 'discovering', processedSitemaps: 0, queuedSitemaps: 0, totalUrls: 0, errorsCount: 0, activeUrl: targetUrl, elapsedMs: 0 });

            const result = await fetchSitemap(targetUrl, {
              maxChildSitemaps: body.maxChildSitemaps,
              maxUrls: body.maxUrls,
              maxFallbackPages: body.maxFallbackPages,
              includeHtmlFallback: parseBooleanParam(body.includeHtmlFallback, true),
              timeoutMs: body.timeoutMs,
              buildTree: false,
              signal: crawlAbort.signal,
              onProgress: (p) => send({ type: 'progress', ...p })
            });

            if (crawlAbort.signal.aborted || closed) {
              closed = true;
              try { controller.close(); } catch {}
              return;
            }

            const { urls, ...meta } = result;
            send({ type: 'meta', success: result.status !== 'failed', data: meta });

            // Emit URLs in 5,000-item chunks so even 500,000+ URLs never exceed JSON string limits
            const CHUNK_SIZE = 5000;
            for (let i = 0; i < urls.length; i += CHUNK_SIZE) {
              if (closed || crawlAbort.signal.aborted) break;
              send({ type: 'urls', items: urls.slice(i, i + CHUNK_SIZE), offset: i, total: urls.length });
            }

            send({ type: 'done', totalUrls: urls.length });
          } catch (err) {
            send({ type: 'error', error: err?.message || 'Failed to fetch sitemap.' });
          } finally {
            if (!closed) {
              closed = true;
              try { controller.close(); } catch {}
            }
          }
        },
        cancel() {
          closed = true;
          try { crawlAbort.abort(); } catch {}
        }
      });

      return new Response(stream, {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'X-Accel-Buffering': 'no'
        }
      });
    }

    const result = await fetchSitemap(targetUrl, {
      maxChildSitemaps: body.maxChildSitemaps,
      maxUrls: body.maxUrls,
      maxFallbackPages: body.maxFallbackPages,
      includeHtmlFallback: parseBooleanParam(body.includeHtmlFallback, true),
      timeoutMs: body.timeoutMs
    });

    if (format === 'xml') {
      const xml = buildXmlSitemap(result.urls);
      return new NextResponse(xml, {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Disposition': 'attachment; filename="sitemap.xml"'
        }
      });
    }

    return NextResponse.json(
      { success: result.status !== 'failed', data: result },
      { status: result.status === 'failed' ? 400 : 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    const isValidation = /valid url|only http|invalid url|invalid \.har/i.test(err?.message || '');
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch sitemap.' },
      { status: isValidation ? 400 : 500, headers: NO_STORE_HEADERS }
    );
  }
}
