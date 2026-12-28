// @ts-nocheck
/* eslint-disable */
import zlib from 'zlib';

/**
 * BendLens Standalone Sitemap Discovery & Extraction Engine
 *
 * Completely isolated from UniversalApiCrawler and existing analysis pipelines.
 * Discovers, fetches, decompresses, and parses XML sitemaps (urlset & sitemapindex),
 * robots.txt Sitemap directives, plain-text sitemaps, RSS/Atom feeds, and optional
 * same-origin HTML link fallback when no XML sitemap is published.
 *
 * Zero external dependencies — pure Node.js (fetch, zlib, URL).
 */

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0'
];

const COMMON_SITEMAP_PATHS = [
  '/sitemap.xml',
  '/sitemapindex.xml',
  '/sitemap_index.xml',
  '/sitemap-index.xml',
  '/wp-sitemap.xml',
  '/sitemap1.xml',
  '/sitemap-0.xml',
  '/sitemap-1.xml',
  '/sitemaps.xml',
  '/sitemap-additional.xml',
  '/sitemap/sitemap.xml',
  '/sitemap/sitemapindex.xml',
  '/sitemaps/sitemap.xml',
  '/sitemap.xml.gz',
  '/sitemap_index.xml.gz',
  '/sitemap-index.xml.gz',
  '/en/sitemap.xml',
  '/en/sitemapindex.xml',
  '/english/sitemap.xml',
  '/english/sitemapindex.xml',
  '/sitemap.txt',
  '/news-sitemap.xml',
  '/post-sitemap.xml',
  '/page-sitemap.xml',
  '/product-sitemap.xml'
];

const STATIC_SKIP_EXT = /\.(?:css|js|mjs|cjs|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|eot|otf|mp4|webm|mp3|wav|pdf|zip|tar|gz|rar|exe|dmg|apk|json)$/i;

function pickUserAgent(seed = 0) {
  return USER_AGENTS[Math.abs(seed) % USER_AGENTS.length];
}

function normalizeInputUrl(raw) {
  let trimmed = String(raw || '').trim().replace(/^["'`]+|["'`]+$/g, '').trim();
  if (!trimmed) {
    throw new Error('Please provide a valid URL.');
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
      throw new Error('Only http:// and https:// URLs are supported.');
    }
    if (/^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/|$)/i.test(trimmed)) {
      trimmed = `http://${trimmed}`;
    } else {
      trimmed = `https://${trimmed}`;
    }
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid URL: "${trimmed}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are supported.');
  }
  parsed.hash = '';
  return parsed;
}

function decodeXmlEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#([0-9]+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .trim();
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isGzipBuffer(buf, contentType = '', url = '') {
  if (buf && buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) return true;
  if (/gzip/i.test(contentType) && /\.gz(\?|$)/i.test(url)) return true;
  return false;
}

function isLooksLikeDirectSitemapUrl(urlObj) {
  const p = (urlObj.pathname || '').toLowerCase();
  return (
    p.endsWith('.xml') ||
    p.endsWith('.xml.gz') ||
    p.endsWith('.gz') ||
    p.endsWith('.txt') ||
    p.includes('sitemap')
  );
}

/**
 * Hard-timeout single-attempt fetch wrapper (prevents stalled streams/sockets from hanging Node).
 */
async function safeFetchBufferOnce(url, options = {}) {
  const timeoutMs = options.timeoutMs || 10000;
  const maxBytes = options.maxBytes || 50 * 1024 * 1024; // Official sitemaps.org 50 MB uncompressed spec limit
  const controller = new AbortController();
  let timer = null;

  const work = (async () => {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': pickUserAgent(options.uaSeed || 0),
        'Accept': options.accept || 'application/xml, text/xml, application/rss+xml, application/atom+xml, text/plain;q=0.8, */*;q=0.5',
        // Avoid Accept-Language / Cache-Control: no-cache — Akamai/enterprise CDNs return synthetic 201/403 Access Denied when present
        ...(options.headers || {})
      }
    });

    const contentType = res.headers.get('content-type') || '';
    const finalUrl = res.url || url;

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        statusText: res.statusText || '',
        contentType,
        finalUrl,
        buffer: Buffer.alloc(0),
        sizeBytes: 0,
        error: `HTTP ${res.status}${res.statusText ? ' ' + res.statusText : ''}`
      };
    }

    const contentLengthHeader = parseInt(res.headers.get('content-length') || '0', 10);
    if (contentLengthHeader > maxBytes) {
      controller.abort();
      return {
        ok: false,
        status: res.status,
        statusText: 'Payload Too Large',
        contentType,
        finalUrl,
        buffer: Buffer.alloc(0),
        sizeBytes: contentLengthHeader,
        error: `Sitemap exceeds ${(maxBytes / (1024 * 1024)).toFixed(0)}MB limit`
      };
    }

    // Read stream incrementally so oversized chunked responses abort early
    const reader = res.body?.getReader ? res.body.getReader() : null;
    if (!reader) {
      const ab = await res.arrayBuffer();
      const buf = Buffer.from(ab.slice(0, maxBytes));
      return {
        ok: true,
        status: res.status,
        statusText: res.statusText || 'OK',
        contentType,
        finalUrl,
        buffer: buf,
        sizeBytes: buf.length,
        truncated: ab.byteLength > maxBytes
      };
    }

    const chunks = [];
    let total = 0;
    let truncated = false;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        if (total + value.byteLength > maxBytes) {
          const allowed = maxBytes - total;
          if (allowed > 0) {
            chunks.push(Buffer.from(value.buffer, value.byteOffset, allowed));
            total += allowed;
          }
          truncated = true;
          try { await reader.cancel(); } catch { }
          break;
        }
        chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
        total += value.byteLength;
      }
    }

    return {
      ok: true,
      status: res.status,
      statusText: res.statusText || 'OK',
      contentType,
      finalUrl,
      buffer: Buffer.concat(chunks, total),
      sizeBytes: total,
      truncated
    };
  })();

  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => {
      try { controller.abort(); } catch { }
      resolve({
        ok: false,
        status: 0,
        statusText: 'Timeout',
        contentType: '',
        finalUrl: url,
        buffer: Buffer.alloc(0),
        sizeBytes: 0,
        error: `Request timed out after ${timeoutMs}ms`
      });
    }, timeoutMs);
  });

  try {
    return await Promise.race([work, timeoutPromise]);
  } catch (err) {
    return {
      ok: false,
      status: 0,
      statusText: 'Network Error',
      contentType: '',
      finalUrl: url,
      buffer: Buffer.alloc(0),
      sizeBytes: 0,
      error: err?.cause?.code || err?.code || err?.message || 'Network request failed'
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const TRANSIENT_HTTP_STATUS = new Set([0, 408, 425, 429, 500, 502, 503, 504]);

function isTransientAccessDenied(res) {
  if (!res || !res.ok || !res.buffer || res.buffer.length === 0 || res.buffer.length > 4096) return false;
  if (res.status === 201) return true;
  const snippet = res.buffer.subarray(0, 400).toString('utf-8');
  return /<title>\s*Access Denied\s*<\/title>/i.test(snippet);
}

/**
 * Deterministic resilient fetch wrapper:
 * - Always uses consistent Chrome UA on attempt 0 so responses don't fluctuate across runs.
 * - Retries transient network errors, timeouts, 429/5xx, and synthetic 201 Access Denied responses.
 */
async function safeFetchBuffer(url, options = {}) {
  const maxRetries = typeof options.retries === 'number' ? options.retries : 2;
  let lastRes = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const attemptOpts = {
      ...options,
      uaSeed: attempt === 0 ? 0 : attempt,
      timeoutMs: Math.min(25000, Math.round((options.timeoutMs || 10000) * (attempt === 0 ? 1 : 1.25)))
    };
    const res = await safeFetchBufferOnce(url, attemptOpts);
    lastRes = res;

    if (res.ok && !isTransientAccessDenied(res)) {
      return res;
    }

    const shouldRetry = attempt < maxRetries && (TRANSIENT_HTTP_STATUS.has(res.status) || isTransientAccessDenied(res));
    if (!shouldRetry) break;

    const delayMs = attempt === 0 ? 300 : 800;
    await new Promise((r) => setTimeout(r, delayMs));
  }

  return lastRes;
}

function decodeSitemapBuffer(buffer, contentType, url) {
  if (!buffer || buffer.length === 0) return '';
  if (isGzipBuffer(buffer, contentType, url)) {
    try {
      const inflated = zlib.gunzipSync(buffer, { maxOutputLength: 60 * 1024 * 1024 });
      return decodeTextWithBom(inflated);
    } catch {
      // Fall through to raw decoding
    }
  }
  return decodeTextWithBom(buffer);
}

function decodeTextWithBom(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    // UTF-16BE -> swap bytes to UTF-16LE
    const even = buf.length - ((buf.length - 2) % 2);
    const swapped = Buffer.allocUnsafe(even - 2);
    for (let i = 2; i < even; i += 2) {
      swapped[i - 2] = buf[i + 1];
      swapped[i - 1] = buf[i];
    }
    return swapped.toString('utf16le');
  }
  return buf.toString('utf-8');
}

function getBaseDomain(hostname = '') {
  const h = String(hostname || '').toLowerCase().replace(/^www\./, '');
  const parts = h.split('.').filter(Boolean);
  if (parts.length <= 2) return h;
  // Handle common two-part public suffixes (e.g., co.uk, com.au, co.in, org.in)
  const twoPart = parts.slice(-2).join('.');
  const commonSecondLevel = /^(?:co|com|org|net|edu|gov|ac)\.[a-z]{2}$/i;
  if (commonSecondLevel.test(twoPart) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

function isSameApexHost(candidateHost, baseApex) {
  if (!baseApex) return true;
  const h = String(candidateHost || '').toLowerCase();
  const base = String(baseApex || '').toLowerCase();
  return h === base || h.endsWith('.' + base);
}

function mergeUrlMetadata(existing, incoming) {
  let bestLastmod = existing.lastmod || incoming.lastmod || null;
  if (existing.lastmod && incoming.lastmod && incoming.lastmod > existing.lastmod) {
    bestLastmod = incoming.lastmod;
  }
  let bestPriority = existing.priority || incoming.priority || null;
  if (existing.priority && incoming.priority && Number(incoming.priority) > Number(existing.priority)) {
    bestPriority = incoming.priority;
  }
  return {
    ...existing,
    lastmod: bestLastmod,
    changefreq: existing.changefreq || incoming.changefreq || null,
    priority: bestPriority,
    imagesCount: Math.max(existing.imagesCount || 0, incoming.imagesCount || 0),
    alternatesCount: Math.max(existing.alternatesCount || 0, incoming.alternatesCount || 0),
    title: existing.title || incoming.title || null,
    isDynamic: Boolean(existing.isDynamic || incoming.isDynamic)
  };
}

function extractSingleTag(block, tagName) {
  const openRe = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tagName}(?:\\s[^>]*)?>`, 'i');
  const m = openRe.exec(block);
  if (!m) return '';
  const start = m.index + m[0].length;
  const closeRe = new RegExp(`</(?:[a-zA-Z0-9_-]+:)?${tagName}\\s*>`, 'i');
  const rest = block.slice(start);
  const c = closeRe.exec(rest);
  if (!c) return '';
  return decodeXmlEntities(rest.slice(0, c.index));
}

function countTagOccurrences(block, tagName) {
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tagName}(?:\\s|>)`, 'gi');
  let count = 0;
  while (re.exec(block) !== null) count++;
  return count;
}

/**
 * Linear-time XML/text/feed sitemap parser.
 */
function parseSitemapContent(rawText, sourceUrl, contentType = '') {
  const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!text) {
    return { type: 'empty', childSitemaps: [], urls: [] };
  }

  // Reject obvious HTML pages masquerading as 200 OK sitemaps (SPA catch-all!)
  const head = text.slice(0, 1200).toLowerCase();
  const isHtmlDoc =
    head.includes('<!doctype html') ||
    (head.includes('<html') && !head.includes('<urlset') && !head.includes('<sitemapindex'));
  if (isHtmlDoc) {
    return { type: 'html', childSitemaps: [], urls: [] };
  }

  // 1. XML Sitemap Index (<sitemapindex>)
  if (/<(?:[a-zA-Z0-9_-]+:)?sitemapindex[\s>]/i.test(text)) {
    const childSitemaps = [];
    const blockRe = /<(?:[a-zA-Z0-9_-]+:)?sitemap(?:\s[^>]*)?>/gi;
    const closeRe = /<\/(?:[a-zA-Z0-9_-]+:)?sitemap\s*>/i;
    let m;
    while ((m = blockRe.exec(text)) !== null) {
      const start = m.index + m[0].length;
      const closeIdx = text.slice(start).search(closeRe);
      if (closeIdx === -1) break;
      const block = text.slice(start, start + closeIdx);
      const loc = extractSingleTag(block, 'loc');
      const lastmod = extractSingleTag(block, 'lastmod') || null;
      if (loc) {
        try {
          const resolved = new URL(loc, sourceUrl).href;
          childSitemaps.push({ loc: resolved, lastmod });
        } catch { }
      }
      blockRe.lastIndex = start + closeIdx + 10;
    }
    return { type: 'index', childSitemaps, urls: [] };
  }

  // 2. XML URL Set (<urlset>)
  if (/<(?:[a-zA-Z0-9_-]+:)?urlset[\s>]/i.test(text) || /<(?:[a-zA-Z0-9_-]+:)?url\s*>\s*<(?:[a-zA-Z0-9_-]+:)?loc/i.test(text)) {
    const urls = [];
    const openRe = /<(?:[a-zA-Z0-9_-]+:)?url(?:\s[^>]*)?>/gi;
    const closeRe = /<\/(?:[a-zA-Z0-9_-]+:)?url\s*>/i;
    let m;
    while ((m = openRe.exec(text)) !== null) {
      const start = m.index + m[0].length;
      const closeIdx = text.slice(start).search(closeRe);
      if (closeIdx === -1) break;
      const block = text.slice(start, start + closeIdx);
      const loc = extractSingleTag(block, 'loc');
      if (loc) {
        try {
          const resolved = new URL(loc, sourceUrl).href;
          const lastmod = extractSingleTag(block, 'lastmod') || null;
          const changefreq = extractSingleTag(block, 'changefreq') || null;
          const rawPriority = extractSingleTag(block, 'priority');
          const priority = rawPriority && !Number.isNaN(Number(rawPriority)) ? rawPriority : null;
          const imagesCount = countTagOccurrences(block, 'image');
          const alternatesCount = (block.match(/rel=["']alternate["']/gi) || []).length;
          const title = extractSingleTag(block, 'title') || null;
          urls.push({
            loc: resolved,
            lastmod,
            changefreq: changefreq ? changefreq.toLowerCase() : null,
            priority,
            imagesCount,
            alternatesCount,
            title
          });
        } catch { }
      }
      openRe.lastIndex = start + closeIdx + 6;
    }
    return { type: 'urlset', childSitemaps: [], urls };
  }

  // 3. RSS Feed (<rss> / <channel>)
  if (/<rss[\s>]/i.test(head) || (/<channel[\s>]/i.test(head) && /<item[\s>]/i.test(text))) {
    const urls = [];
    const openRe = /<item(?:\s[^>]*)?>/gi;
    const closeRe = /<\/item\s*>/i;
    let m;
    while ((m = openRe.exec(text)) !== null) {
      const start = m.index + m[0].length;
      const closeIdx = text.slice(start).search(closeRe);
      if (closeIdx === -1) break;
      const block = text.slice(start, start + closeIdx);
      const loc = extractSingleTag(block, 'link');
      const lastmod = extractSingleTag(block, 'pubDate') || null;
      const title = extractSingleTag(block, 'title') || null;
      if (loc) {
        try {
          urls.push({
            loc: new URL(loc, sourceUrl).href,
            lastmod,
            changefreq: null,
            priority: null,
            imagesCount: 0,
            alternatesCount: 0,
            title
          });
        } catch { }
      }
      openRe.lastIndex = start + closeIdx + 7;
    }
    return { type: 'feed', childSitemaps: [], urls };
  }

  // 4. Atom Feed (<feed>)
  if (/<feed[\s>]/i.test(head) && /<entry[\s>]/i.test(text)) {
    const urls = [];
    const openRe = /<entry(?:\s[^>]*)?>/gi;
    const closeRe = /<\/entry\s*>/i;
    let m;
    while ((m = openRe.exec(text)) !== null) {
      const start = m.index + m[0].length;
      const closeIdx = text.slice(start).search(closeRe);
      if (closeIdx === -1) break;
      const block = text.slice(start, start + closeIdx);
      const linkMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*>/i);
      const loc = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
      const lastmod = extractSingleTag(block, 'updated') || extractSingleTag(block, 'published') || null;
      const title = extractSingleTag(block, 'title') || null;
      if (loc) {
        try {
          urls.push({
            loc: new URL(loc, sourceUrl).href,
            lastmod,
            changefreq: null,
            priority: null,
            imagesCount: 0,
            alternatesCount: 0,
            title
          });
        } catch { }
      }
      openRe.lastIndex = start + closeIdx + 8;
    }
    return { type: 'feed', childSitemaps: [], urls };
  }

  // 5. Plain-text sitemap (one URL per line)
  const isTextCandidate = /text\/plain/i.test(contentType) || /\.txt(\?|$)/i.test(sourceUrl);
  if (isTextCandidate || /^https?:\/\//i.test(text)) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const urls = [];
    let validCount = 0;
    for (const line of lines) {
      if (line.startsWith('#')) continue;
      if (/^https?:\/\/\S+$/i.test(line)) {
        validCount++;
        try {
          urls.push({
            loc: new URL(line).href,
            lastmod: null,
            changefreq: null,
            priority: null,
            imagesCount: 0,
            alternatesCount: 0,
            title: null
          });
        } catch { }
      } else {
        // Non-URL text payload — not a plain-text sitemap
        if (validCount === 0) break;
      }
    }
    if (urls.length > 0 && urls.length >= Math.floor(lines.filter(l => !l.startsWith('#')).length * 0.6)) {
      return { type: 'txt', childSitemaps: [], urls };
    }
  }

  return { type: 'unknown', childSitemaps: [], urls: [] };
}

function parseRobotsTxt(text, origin) {
  const sitemaps = [];
  const seen = new Set();
  let disallowCount = 0;
  let allowCount = 0;

  if (!text) return { sitemaps, disallowCount, allowCount };
  const lines = String(text).split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const smMatch = line.match(/^sitemap\s*:\s*(\S+)/i);
    if (smMatch) {
      try {
        const resolved = new URL(smMatch[1].trim(), origin).href;
        if (!seen.has(resolved)) {
          seen.add(resolved);
          sitemaps.push(resolved);
        }
      } catch { }
      continue;
    }
    if (/^disallow\s*:/i.test(line)) disallowCount++;
    else if (/^allow\s*:/i.test(line)) allowCount++;
  }
  return { sitemaps, disallowCount, allowCount };
}

function extractHtmlSitemapLinks(html, baseUrl) {
  const results = [];
  if (!html) return results;
  const re = /<link\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const tag = m[0];
    if (!/rel\s*=\s*["'][^"']*sitemap[^"']*["']/i.test(tag)) continue;
    const hrefMatch = tag.match(/href\s*=\s*["']([^"']+)["']/i);
    if (hrefMatch) {
      try {
        results.push(new URL(decodeXmlEntities(hrefMatch[1]), baseUrl).href);
      } catch { }
    }
  }
  return results;
}

function extractSameOriginLinks(html, baseUrl, targetOrigin, options = {}) {
  const links = [];
  if (!html) return links;
  const matchApex = Boolean(options.matchApex);
  let targetApex = '';
  try {
    targetApex = getBaseDomain(new URL(targetOrigin).hostname);
  } catch { }

  const seen = new Set();
  const pushCandidate = (rawHref) => {
    const cleaned = decodeXmlEntities(String(rawHref || '').trim());
    if (!cleaned || cleaned.startsWith('#')) return;
    if (/^(?:mailto:|tel:|javascript:|data:|blob:|about:)/i.test(cleaned)) return;
    try {
      const resolved = new URL(cleaned, baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
      const allowedHost = matchApex
        ? isSameApexHost(resolved.hostname, targetApex)
        : resolved.origin === targetOrigin;
      if (!allowedHost) return;
      if (STATIC_SKIP_EXT.test(resolved.pathname)) return;
      resolved.hash = '';
      const clean = resolved.href;
      if (!seen.has(clean)) {
        seen.add(clean);
        links.push(clean);
      }
    } catch { }
  };

  // <a href=...> and <area href=...> (supports double-quoted, single-quoted, unquoted, and #fragments)
  const anchorRe = /<(?:a|area)\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/gi;
  let m;
  while ((m = anchorRe.exec(html)) !== null) {
    pushCandidate(m[1] ?? m[2] ?? m[3]);
  }

  // <link rel="canonical|alternate" href=...>
  const linkRe = /<link\b[^>]*>/gi;
  while ((m = linkRe.exec(html)) !== null) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']?[^"'>]*(?:canonical|alternate)/i.test(tag)) continue;
    const hm = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/i);
    if (hm) pushCandidate(hm[1] ?? hm[2] ?? hm[3]);
  }

  // <meta property="og:url" content=...>
  const metaRe = /<meta\b[^>]*>/gi;
  while ((m = metaRe.exec(html)) !== null) {
    const tag = m[0];
    if (!/\b(?:property|name)\s*=\s*["']?og:url["'\s>]/i.test(tag)) continue;
    const cm = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/i);
    if (cm) pushCandidate(cm[1] ?? cm[2] ?? cm[3]);
  }

  return links;
}

const SPA_SKIP_PREFIX = /^\/(?:api|api-docs|_next|_nuxt|_astro|__|assets|static|chunks|wp-json|wp-includes|wp-content|graphql|sockjs-node|cdn-cgi|node_modules)(?:\/|$)/i;
const SPA_SKIP_EXACT = /^\/(?:index\.html|favicon\.ico|robots\.txt|manifest\.json|sitemap\.xml|service-worker\.js|sw\.js|undefined|null|true|false)$/i;

function isValidSpaRoute(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return null;
  let p = rawPath.trim();
  if (!p.startsWith('/') || p.length > 140) return null;
  if (p.startsWith('//')) return null;
  if (/[\s"'`\\(){}[\]<>|;,^$+=!?@&%]/.test(p)) return null;
  if (p.includes('..') || p.includes('/*')) return null;
  if (/^\/[a-zA-Z]$/.test(p)) return null; // single-letter minified junk like /e, /n, /t
  if (/^\/:/.test(p)) return null;
  if (/^\/[0-9]+$/.test(p)) return null;

  // Strip trailing slash except root
  if (p.length > 1) p = p.replace(/\/+$/, '');
  if (!p) p = '/';

  if (p !== '/' && !/^\/[a-zA-Z0-9][a-zA-Z0-9_/:.*-]*$/.test(p)) return null;
  if (SPA_SKIP_EXACT.test(p)) return null;
  if (SPA_SKIP_PREFIX.test(p)) return null;
  if (STATIC_SKIP_EXT.test(p)) return null;
  // Filter obvious MIME-type strings like /json, /plain, /xml, /octet-stream
  if (/^\/(?:json|xml|plain|html|css|javascript|octet-stream|form-data|svg\+xml|png|jpeg|webp)$/i.test(p)) return null;
  // Filter date/regex fragments
  if (/^\d{4}-\d{2}/.test(p.slice(1))) return null;

  const isDynamic = p.includes(':') || p.includes('*') || p.includes('[');
  return { path: p, isDynamic };
}

function getEffectiveBaseUrl(html, fallbackUrl) {
  if (html) {
    const baseMatch = html.match(/<base\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/i);
    if (baseMatch) {
      const rawBase = decodeXmlEntities(baseMatch[1] ?? baseMatch[2] ?? baseMatch[3]);
      if (rawBase) {
        try {
          return new URL(rawBase, fallbackUrl).href;
        } catch { }
      }
    }
  }
  return fallbackUrl;
}

function extractSpaScriptUrls(html, pageUrl, targetOrigin) {
  const urls = [];
  if (!html) return urls;
  const seen = new Set();
  const baseUrl = getEffectiveBaseUrl(html, pageUrl);
  let targetApex = '';
  try {
    targetApex = getBaseDomain(new URL(targetOrigin).hostname);
  } catch { }

  const add = (rawSrc) => {
    const cleaned = decodeXmlEntities(String(rawSrc || '').trim());
    if (!cleaned || /^data:|^blob:|^javascript:/i.test(cleaned)) return;
    try {
      const resolved = new URL(cleaned, baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
      if (!isSameApexHost(resolved.hostname, targetApex)) return;
      if (isSkippedTrackerHost(resolved.hostname)) return;
      if (!/\.m?js(\?|$)|\/_next\/static\/|\/assets\/|\/_nuxt\/|\/_astro\/|\/build\//i.test(resolved.pathname + resolved.search)) return;
      if (!seen.has(resolved.href)) {
        seen.add(resolved.href);
        urls.push(resolved.href);
      }
    } catch { }
  };

  let m;
  const scriptRe = /<script\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/gi;
  while ((m = scriptRe.exec(html)) !== null) {
    add(m[1] ?? m[2] ?? m[3]);
  }
  const preloadRe = /<link\b[^>]*>/gi;
  while ((m = preloadRe.exec(html)) !== null) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']?(?:modulepreload|preload)/i.test(tag)) continue;
    if (/preload/i.test(tag) && !/\bas\s*=\s*["']?script/i.test(tag) && !/modulepreload/i.test(tag)) continue;
    const hm = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/i);
    if (hm) add(hm[1] ?? hm[2] ?? hm[3]);
  }

  return urls;
}

function extractInlineScripts(html) {
  const blocks = [];
  if (!html) return blocks;
  const re = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[1] && m[1].length > 10) blocks.push(m[1]);
  }
  return blocks;
}

function extractNextBuildManifestUrl(html, origin) {
  if (!html) return null;
  const nextDataMatch = html.match(/"buildId"\s*:\s*"([A-Za-z0-9_-]{4,80})"/);
  if (nextDataMatch) {
    return `${origin}/_next/static/${nextDataMatch[1]}/_buildManifest.js`;
  }
  return null;
}

function extractFeedLinks(html, baseUrl, targetOrigin) {
  const feeds = [];
  if (!html) return feeds;
  const seen = new Set();
  const linkRe = /<link\b[^>]*>/gi;
  let m;
  while ((m = linkRe.exec(html)) !== null) {
    const tag = m[0];
    if (!/\btype\s*=\s*["']?application\/(?:rss|atom)\+xml/i.test(tag)) continue;
    const hm = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/i);
    if (!hm) continue;
    try {
      const resolved = new URL(decodeXmlEntities(hm[1] ?? hm[2] ?? hm[3]), baseUrl);
      if (resolved.origin === targetOrigin && !seen.has(resolved.href)) {
        seen.add(resolved.href);
        feeds.push(resolved.href);
      }
    } catch { }
  }
  return feeds;
}

function extractManifestUrl(html, baseUrl, targetOrigin) {
  if (!html) return null;
  const linkRe = /<link\b[^>]*>/gi;
  let m;
  while ((m = linkRe.exec(html)) !== null) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']?manifest["'\s>]/i.test(tag)) continue;
    const hm = tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/i);
    if (!hm) continue;
    try {
      const resolved = new URL(decodeXmlEntities(hm[1] ?? hm[2] ?? hm[3]), baseUrl);
      if (resolved.origin === targetOrigin) return resolved.href;
    } catch { }
  }
  return `${targetOrigin}/manifest.json`;
}

function formatWaybackTimestamp(ts) {
  if (!ts || typeof ts !== 'string' || ts.length < 8) return null;
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
}

async function fetchWaybackArchiveUrls(hostname, baseApex, timeoutMs = 8000, limit = 1000) {
  const cleanHost = String(hostname || '').toLowerCase().replace(/^www\./, '');
  if (!cleanHost || /^(?:localhost|127\.0\.0\.1|\d+\.\d+\.\d+\.\d+)$/i.test(cleanHost)) {
    return { ok: false, urls: [], error: 'Localhost/IP not indexed in archive' };
  }
  const cdxUrl = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(cleanHost)}/*&output=json&fl=original,timestamp&filter=statuscode:200&filter=mimetype:text/html&collapse=urlkey&limit=${Math.min(10000, limit)}`;
  const res = await safeFetchBuffer(cdxUrl, {
    timeoutMs,
    maxBytes: 4 * 1024 * 1024,
    accept: 'application/json,text/plain,*/*;q=0.8'
  });
  if (!res.ok || res.buffer.length === 0) {
    return { ok: false, urls: [], error: res.error || 'Archive query failed' };
  }
  try {
    const rows = JSON.parse(res.buffer.toString('utf-8'));
    if (!Array.isArray(rows) || rows.length <= 1) return { ok: true, urls: [], cdxUrl };
    const urls = [];
    const seen = new Set();
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!Array.isArray(row) || !row[0]) continue;
      try {
        const u = new URL(row[0]);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
        if (!isSameApexHost(u.hostname, baseApex)) continue;
        if (STATIC_SKIP_EXT.test(u.pathname)) continue;
        if (SPA_SKIP_PREFIX.test(u.pathname)) continue;
        u.hash = '';
        // Prefer canonical https when archive has http
        const clean = u.href.replace(/^http:\/\//i, 'https://');
        if (seen.has(clean)) continue;
        seen.add(clean);
        urls.push({
          loc: clean,
          lastmod: formatWaybackTimestamp(String(row[1] || '')),
          changefreq: null,
          priority: null,
          imagesCount: 0,
          alternatesCount: 0,
          title: null
        });
      } catch { }
    }
    return { ok: true, urls, cdxUrl };
  } catch {
    return { ok: false, urls: [], error: 'Invalid archive response' };
  }
}

function extractSpaRoutesFromJs(jsText) {
  const routesMap = new Map();
  if (!jsText || typeof jsText !== 'string') return [];

  const register = (rawCandidate, fromRouter = false, needsVerify = false) => {
    const info = isValidSpaRoute(rawCandidate);
    if (!info) return;
    const existing = routesMap.get(info.path);
    if (!existing) {
      routesMap.set(info.path, {
        path: info.path,
        isDynamic: info.isDynamic,
        fromRouter,
        needsVerify
      });
    } else {
      if (fromRouter) existing.fromRouter = true;
      if (!needsVerify) existing.needsVerify = false;
    }
  };

  let m;
  // 1. Router definitions: path:"/foo", path: '/bar/:id' (high confidence)
  const pathRe = /\bpath\s*:\s*["'](\/[^"'\s?#\\]{0,140})["']/g;
  while ((m = pathRe.exec(jsText)) !== null) {
    register(m[1], true, false);
  }

  // 2. JSX / template links: to:"/foo", href:"/bar" (high confidence)
  const linkRe = /\b(?:to|href)\s*:\s*["'](\/[^"'\s?#\\]{0,140})["']/g;
  while ((m = linkRe.exec(jsText)) !== null) {
    register(m[1], false, false);
  }

  // 3. Programmatic navigations: navigate, router.push, router.replace, history.push/replace, redirect (high confidence)
  const navRe = /\b(?:navigate|router\.push|router\.replace|history\.push|history\.replace|redirect)\s*\(\s*["'](\/[^"'\s?#\\]{0,140})["']/g;
  while ((m = navRe.exec(jsText)) !== null) {
    register(m[1], false, false);
  }
  // Minified Next.js App Router calls like .replace("/signin") or .push("/dashboard")
  const minNavRe = /\.(?:replace|push)\(\s*["'](\/[a-zA-Z0-9][a-zA-Z0-9_/-]{1,100})["']\s*\)/g;
  while ((m = minNavRe.exec(jsText)) !== null) {
    register(m[1], false, true);
  }

  // 4. Pathname guard comparisons in layouts/middleware (e.g., "/login"===e, e==="/signin", e.startsWith("/nodal-officer/login"))
  //    Marked needsVerify: true so they are ONLY added if live HTTP GET returns 200 HTML (0% false positives!)
  const yodaEqRe = /["'](\/[a-zA-Z0-9][a-zA-Z0-9_/-]{1,100})["']\s*===?\s*[a-zA-Z_$][a-zA-Z0-9_$]*/g;
  while ((m = yodaEqRe.exec(jsText)) !== null) {
    register(m[1], false, true);
  }
  const eqRe = /(?:pathname|location\.pathname|[a-zA-Z_$][a-zA-Z0-9_$]*)\s*===?\s*["'](\/[a-zA-Z0-9][a-zA-Z0-9_/-]{1,100})["']/g;
  while ((m = eqRe.exec(jsText)) !== null) {
    register(m[1], false, true);
  }
  const startsWithRe = /\.startsWith\s*\(\s*["'](\/[a-zA-Z0-9][a-zA-Z0-9_/-]{1,100})["']\s*\)/g;
  while ((m = startsWithRe.exec(jsText)) !== null) {
    register(m[1], false, true);
  }

  // 5. Next.js _buildManifest.js sortedPages & route object keys (high confidence)
  const sortedPagesMatch = jsText.match(/sortedPages\s*:\s*\[([^\]]{1,50000})\]/);
  if (sortedPagesMatch) {
    const pageStrRe = /["'](\/[^"'\s?#\\]{0,140})["']/g;
    while ((m = pageStrRe.exec(sortedPagesMatch[1])) !== null) {
      register(m[1], true, false);
    }
  }
  if (jsText.includes('__BUILD_MANIFEST')) {
    const bmKeyRe = /["'](\/[a-zA-Z0-9_/:[\].*-]{0,120})["']\s*:\s*\[/g;
    while ((m = bmKeyRe.exec(jsText)) !== null) {
      register(m[1], true, false);
    }
  }

  return Array.from(routesMap.values());
}

function extractCandidateRouteChunkUrls(jsText, scriptUrl, targetOrigin) {
  const urls = [];
  const seen = new Set();
  const re = /["']((?:\.\.?\/|\/)?(?:assets\/|_next\/static\/chunks\/|_nuxt\/|_astro\/|build\/)?[A-Za-z0-9_.-]*(?:route|router|app|page|pages|main|layout|nav|index|chunk)[A-Za-z0-9_.-]*\.js)["']/gi;
  let m;
  let targetApex = '';
  try {
    targetApex = getBaseDomain(new URL(targetOrigin).hostname);
  } catch { }
  while ((m = re.exec(jsText)) !== null) {
    try {
      const resolved = new URL(m[1], scriptUrl);
      if (isSameApexHost(resolved.hostname, targetApex) && resolved.href !== scriptUrl && !seen.has(resolved.href)) {
        seen.add(resolved.href);
        urls.push(resolved.href);
      }
    } catch { }
  }
  return urls;
}

function enrichUrlEntry(entry, sourceSitemap, discoveryMethod) {
  let pathname = '/';
  let hostname = '';
  let section = '/';
  let depth = 0;

  try {
    const u = new URL(entry.loc);
    pathname = u.pathname || '/';
    hostname = u.hostname;
    const segments = pathname.split('/').filter(Boolean);
    depth = segments.length;
    section = segments.length > 0 ? `/${segments[0]}` : '/';
  } catch { }

  return {
    loc: entry.loc,
    path: pathname,
    hostname,
    section,
    depth,
    lastmod: entry.lastmod || null,
    changefreq: entry.changefreq || null,
    priority: entry.priority || null,
    imagesCount: entry.imagesCount || 0,
    alternatesCount: entry.alternatesCount || 0,
    title: entry.title || null,
    isDynamic: Boolean(entry.isDynamic),
    sourceSitemap,
    discoveryMethod
  };
}

/**
 * Builds a nested hierarchical folder tree from flat URL entries.
 * Uncapped by default so no folder or URL is ever omitted; callers may pass an explicit maxNodes.
 */
function buildUrlTree(urls, maxNodes = Infinity) {
  const root = {
    name: '/',
    path: '/',
    urlCount: 0,
    directUrl: null,
    childrenMap: new Map()
  };
  let nodeCount = 1;
  let truncated = false;

  for (const item of urls) {
    root.urlCount++;
    const segments = (item.path || '/').split('/').filter(Boolean);
    if (segments.length === 0) {
      root.directUrl = item;
      continue;
    }

    let current = root;
    let builtPath = '';
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      builtPath += `/${seg}`;
      let child = current.childrenMap.get(seg);
      if (!child) {
        if (nodeCount >= maxNodes) {
          truncated = true;
          break;
        }
        child = {
          name: seg,
          path: builtPath,
          urlCount: 0,
          directUrl: null,
          childrenMap: new Map()
        };
        current.childrenMap.set(seg, child);
        nodeCount++;
      }
      child.urlCount++;
      if (i === segments.length - 1) {
        child.directUrl = item;
      }
      current = child;
    }
  }

  function serialize(node) {
    const children = Array.from(node.childrenMap.values())
      .sort((a, b) => b.urlCount - a.urlCount || a.name.localeCompare(b.name))
      .map(serialize);
    return {
      name: node.name,
      path: node.path,
      urlCount: node.urlCount,
      loc: node.directUrl ? node.directUrl.loc : null,
      lastmod: node.directUrl ? node.directUrl.lastmod : null,
      priority: node.directUrl ? node.directUrl.priority : null,
      changefreq: node.directUrl ? node.directUrl.changefreq : null,
      children
    };
  }

  return { tree: serialize(root), truncated, nodeCount };
}

async function runWithConcurrency(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (true) {
      const current = idx++;
      if (current >= items.length) break;
      results[current] = await fn(items[current], current);
    }
  }
  const workers = Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Generates a valid XML sitemap document string from URL entries.
 */
export function buildXmlSitemap(urls, options = {}) {
  const excludeDynamic = options.excludeDynamic !== false;
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
  ];
  for (const u of urls) {
    if (excludeDynamic && u.isDynamic) continue;
    lines.push('  <url>');
    lines.push(`    <loc>${escapeXml(u.loc)}</loc>`);
    if (u.lastmod) lines.push(`    <lastmod>${escapeXml(u.lastmod)}</lastmod>`);
    if (u.changefreq) lines.push(`    <changefreq>${escapeXml(u.changefreq)}</changefreq>`);
    if (u.priority) lines.push(`    <priority>${escapeXml(u.priority)}</priority>`);
    lines.push('  </url>');
  }
  lines.push('</urlset>');
  return lines.join('\n');
}

/**
 * Main entry point: discovers and extracts the sitemap of any provided URL.
 */
export async function fetchSitemap(rawUrl, options = {}) {
  const startTime = Date.now();
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  // True uncapped traversal by default — goes all the way to the bottom until the queue is empty.
  // Callers may still pass explicit positive numbers if they want bounded runs.
  const rawMaxChild = Number(options.maxChildSitemaps);
  const maxChildSitemaps = Number.isFinite(rawMaxChild) && rawMaxChild > 0 ? rawMaxChild : Infinity;
  const rawMaxUrls = Number(options.maxUrls);
  const maxUrls = Number.isFinite(rawMaxUrls) && rawMaxUrls > 0 ? rawMaxUrls : Infinity;
  const includeHtmlFallback = options.includeHtmlFallback !== false;
  const rawMaxFallback = Number(options.maxFallbackPages);
  const maxFallbackPages = Number.isFinite(rawMaxFallback) && rawMaxFallback > 0 ? rawMaxFallback : Infinity;
  const timeoutMs = Math.max(2000, Math.min(25000, Number(options.timeoutMs) || 10000));
  const rawBudget = Number(options.budgetMs);
  const globalDeadline = Number.isFinite(rawBudget) && rawBudget > 0
    ? startTime + rawBudget
    : (isServerless ? startTime + 48000 : Infinity);
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;
  const abortSignal = options.signal || null;
  const isAborted = () => Boolean(abortSignal && abortSignal.aborted);

  let lastProgressEmit = 0;
  let errorsRunningCount = 0;
  let processedSitemapsCount = 0;

  const parsedTarget = normalizeInputUrl(rawUrl);
  const targetUrl = parsedTarget.href;
  let canonicalOrigin = parsedTarget.origin;

  const isDirectSitemap = isLooksLikeDirectSitemapUrl(parsedTarget);

  const visitedSitemaps = new Set();
  const sitemapsDiscovered = [];
  const probedPaths = [];
  const urlIndexMap = new Map();
  const allUrls = [];

  const emitProgress = (phase, activeUrl = '', force = false) => {
    if (!onProgress) return;
    const now = Date.now();
    if (!force && now - lastProgressEmit < 250) return;
    lastProgressEmit = now;
    try {
      onProgress({
        phase,
        processedSitemaps: processedSitemapsCount,
        queuedSitemaps: getQueuedCount(),
        totalUrls: allUrls.length,
        errorsCount: errorsRunningCount,
        activeUrl,
        elapsedMs: now - startTime
      });
    } catch { }
  };
  let duplicatesRemoved = 0;
  let truncated = false;
  let robotsTxtFound = false;
  let robotsTxtUrl = `${canonicalOrigin}/robots.txt`;
  let robotsSitemaps = [];
  let robotsStats = { disallowCount: 0, allowCount: 0 };
  let homepageHtml = '';
  let homepageError = null;

  const liveMethodRank = {
    'xml-sitemap': 5,
    'feed': 4,
    'spa-bundle': 3,
    'html-crawl': 2,
    'wayback-cdx': 1
  };

  const addUrls = (entries, sourceSitemap, method) => {
    for (const entry of entries) {
      if (!entry?.loc) continue;
      const existingIdx = urlIndexMap.get(entry.loc);
      if (existingIdx !== undefined) {
        duplicatesRemoved++;
        // Merge missing metadata deterministically & upgrade to higher-authority source
        const prev = allUrls[existingIdx];
        const merged = mergeUrlMetadata(prev, entry);
        const incomingRank = liveMethodRank[method] || 0;
        const prevRank = liveMethodRank[prev.discoveryMethod] || 0;
        if (incomingRank > prevRank) {
          allUrls[existingIdx] = {
            ...merged,
            sourceSitemap,
            discoveryMethod: method
          };
        } else {
          allUrls[existingIdx] = merged;
        }
        continue;
      }
      if (allUrls.length >= maxUrls) {
        truncated = true;
        return;
      }
      urlIndexMap.set(entry.loc, allUrls.length);
      allUrls.push(enrichUrlEntry(entry, sourceSitemap, method));
    }
  };

  // O(1) dual FIFO queues (leaf sitemaps vs nested sitemap indexes) — scales effortlessly to 100,000+ sitemaps
  // without repeated O(N log N) sorting or O(N) Array.splice(0) shifts.
  const leafQueue = [];
  let leafHead = 0;
  const indexQueue = [];
  let indexHead = 0;
  const isLikelyIndexUrl = (u) => /sitemap[-_]?index/i.test(u);
  const getQueuedCount = () => (leafQueue.length - leafHead) + (indexQueue.length - indexHead);
  const hasQueuedSitemaps = () => getQueuedCount() > 0;

  const enqueueSitemap = (url, discoveredVia) => {
    try {
      const normalized = new URL(url, canonicalOrigin).href;
      if (!visitedSitemaps.has(normalized)) {
        visitedSitemaps.add(normalized);
        if (isLikelyIndexUrl(normalized)) {
          indexQueue.push({ url: normalized, discoveredVia });
        } else {
          leafQueue.push({ url: normalized, discoveredVia });
        }
      }
    } catch { }
  };

  const processQueue = async (concurrency = 6) => {
    let leafProcessed = 0;
    let indexProcessed = 0;
    const maxIndexExpansions = Number.isFinite(maxChildSitemaps)
      ? Math.max(8, Math.floor(maxChildSitemaps / 2))
      : Infinity;

    while (!isAborted() && hasQueuedSitemaps() && Date.now() < globalDeadline && allUrls.length < maxUrls) {
      const batch = [];
      // Always drain leaf urlset sitemaps first (O(1) dequeue), then nested indexes (O(1) dequeue)
      while (batch.length < concurrency && leafHead < leafQueue.length) {
        if (leafProcessed >= maxChildSitemaps) {
          truncated = true;
          break;
        }
        batch.push(leafQueue[leafHead++]);
        leafProcessed++;
      }
      while (batch.length < concurrency && indexHead < indexQueue.length) {
        if (indexProcessed >= maxIndexExpansions) {
          truncated = true;
          indexHead = indexQueue.length;
          break;
        }
        batch.push(indexQueue[indexHead++]);
        indexProcessed++;
      }

      if (batch.length === 0) break;

      await Promise.all(
        batch.map(async (item, idx) => {
          if (isAborted() || Date.now() >= globalDeadline) return;
          let res = await safeFetchBuffer(item.url, {
            timeoutMs: Math.min(timeoutMs, Math.max(2000, globalDeadline - Date.now())),
            accept: 'application/xml, text/xml, application/rss+xml, application/atom+xml, text/plain;q=0.8, */*;q=0.5',
            uaSeed: 0
          });
          processedSitemapsCount++;

          if (!res.ok) {
            errorsRunningCount++;
            sitemapsDiscovered.push({
              url: item.url,
              finalUrl: res.finalUrl || item.url,
              discoveredVia: item.discoveredVia,
              type: 'error',
              status: res.status,
              urlCount: 0,
              childCount: 0,
              sizeBytes: res.sizeBytes || 0,
              contentType: res.contentType || '',
              error: res.status === 404
                ? 'HTTP 404 Not Found on target server (dead link in sitemap index)'
                : (res.error || 'Failed to fetch sitemap')
            });
            emitProgress('sitemaps', item.url);
            return;
          }

          let decoded = decodeSitemapBuffer(res.buffer, res.contentType, res.finalUrl || item.url);
          let parsed = parseSitemapContent(decoded, res.finalUrl || item.url, res.contentType);

          // If an XML sitemap URL returned HTML (e.g. content-negotiation glitch or transient redirect like /sgsync),
          // wait briefly and retry with strict XML Accept header (max 2 retries) before marking as HTML.
          if (parsed.type === 'html' && /\.xml(\.gz)?(\?|$)/i.test(item.url) && !isAborted() && Date.now() < globalDeadline) {
            const isSameUrl = res.finalUrl === item.url;
            const retryDelays = isSameUrl ? [350, 900] : [500, 1400];
            for (let attempt = 0; attempt < retryDelays.length; attempt++) {
              if (isAborted() || Date.now() >= globalDeadline) break;
              await new Promise((r) => setTimeout(r, retryDelays[attempt]));
              const retryRes = await safeFetchBuffer(item.url, {
                timeoutMs: Math.min(timeoutMs, Math.max(2000, globalDeadline - Date.now())),
                accept: 'application/xml, text/xml, */*;q=0.1',
                uaSeed: attempt === 0 ? 0 : 1,
                retries: 1
              });
              if (retryRes.ok) {
                const retryDecoded = decodeSitemapBuffer(retryRes.buffer, retryRes.contentType, retryRes.finalUrl || item.url);
                const retryParsed = parseSitemapContent(retryDecoded, retryRes.finalUrl || item.url, retryRes.contentType);
                if (retryParsed.type !== 'html') {
                  res = retryRes;
                  decoded = retryDecoded;
                  parsed = retryParsed;
                  break;
                }
                // Stop retrying early if both attempts redirected to the exact same permanent HTML destination
                if (attempt === 0 && retryRes.finalUrl === res.finalUrl && retryRes.finalUrl !== item.url && !/sgsync|challenge|sorry/i.test(retryRes.finalUrl)) {
                  break;
                }
              }
            }
          }

          if (parsed.type === 'index') {
            sitemapsDiscovered.push({
              url: item.url,
              finalUrl: res.finalUrl || item.url,
              discoveredVia: item.discoveredVia,
              type: 'index',
              status: res.status,
              urlCount: 0,
              childCount: parsed.childSitemaps.length,
              sizeBytes: res.sizeBytes,
              contentType: res.contentType,
              error: null
            });
            // Sort children deterministically once when parsed (keeps O(1) queue order identical across runs)
            const sortedChildren = parsed.childSitemaps.slice().sort((a, b) => a.loc.localeCompare(b.loc));
            for (const child of sortedChildren) {
              if (Number.isFinite(maxChildSitemaps) && visitedSitemaps.size >= Math.max(500, maxChildSitemaps * 12)) {
                truncated = true;
                break;
              }
              enqueueSitemap(child.loc, `index:${item.url}`);
            }
          } else if (parsed.type === 'urlset' || parsed.type === 'txt' || parsed.type === 'feed') {
            const beforeCount = allUrls.length;
            addUrls(parsed.urls, item.url, parsed.type === 'feed' ? 'feed' : 'xml-sitemap');
            sitemapsDiscovered.push({
              url: item.url,
              finalUrl: res.finalUrl || item.url,
              discoveredVia: item.discoveredVia,
              type: parsed.type,
              status: res.status,
              urlCount: parsed.urls.length,
              uniqueAdded: allUrls.length - beforeCount,
              childCount: 0,
              sizeBytes: res.sizeBytes,
              contentType: res.contentType,
              truncated: Boolean(res.truncated),
              error: null
            });
          } else {
            sitemapsDiscovered.push({
              url: item.url,
              finalUrl: res.finalUrl || item.url,
              discoveredVia: item.discoveredVia,
              type: parsed.type,
              status: res.status,
              urlCount: 0,
              childCount: 0,
              sizeBytes: res.sizeBytes,
              contentType: res.contentType,
              error: parsed.type === 'html'
                ? (res.finalUrl && res.finalUrl !== item.url
                    ? `Redirected to HTML page (${res.finalUrl}) instead of XML sitemap`
                    : 'Returned HTML instead of XML sitemap')
                : 'Unrecognized sitemap format'
            });
          }
          emitProgress('sitemaps', item.url);
        })
      );
    }
    emitProgress('sitemaps', '', true);
  };

  // STEP 1: Direct sitemap URL fast-path
  if (isDirectSitemap) {
    probedPaths.push(targetUrl);
    enqueueSitemap(targetUrl, 'direct');
    await processQueue(6);
  }

  // STEP 2: Check apex vs www canonical redirect using robots.txt + homepage in parallel
  if (allUrls.length === 0 && !isDirectSitemap) {
    const robotsUrl = `${canonicalOrigin}/robots.txt`;
    const [robotsRes, homeRes] = await Promise.all([
      safeFetchBuffer(robotsUrl, {
        timeoutMs: Math.min(7000, timeoutMs),
        accept: 'text/plain,*/*;q=0.8',
        uaSeed: 0
      }),
      safeFetchBuffer(targetUrl, {
        timeoutMs: Math.min(8000, timeoutMs),
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        uaSeed: 1
      })
    ]);

    // Track canonical redirect origin (e.g., etihad.com -> www.etihad.com)
    if (homeRes.ok && homeRes.finalUrl) {
      try {
        const finalOrigin = new URL(homeRes.finalUrl).origin;
        if (finalOrigin && finalOrigin !== canonicalOrigin) {
          canonicalOrigin = finalOrigin;
          robotsTxtUrl = `${canonicalOrigin}/robots.txt`;
        }
      } catch { }
    } else if (!homeRes.ok && homeRes.error) {
      homepageError = homeRes.error;
    }

    if (homeRes.ok && homeRes.buffer.length > 0) {
      homepageHtml = decodeSitemapBuffer(homeRes.buffer, homeRes.contentType, homeRes.finalUrl);
    }

    // If initial robots.txt failed or origin redirected, check canonical robots.txt
    let effectiveRobotsRes = robotsRes;
    if (robotsRes.finalUrl) {
      try {
        const rOrigin = new URL(robotsRes.finalUrl).origin;
        if (rOrigin && rOrigin !== canonicalOrigin && !homeRes.ok) {
          canonicalOrigin = rOrigin;
          robotsTxtUrl = `${canonicalOrigin}/robots.txt`;
        }
      } catch { }
    }
    if (!robotsRes.ok && canonicalOrigin !== parsedTarget.origin && Date.now() < globalDeadline) {
      effectiveRobotsRes = await safeFetchBuffer(`${canonicalOrigin}/robots.txt`, {
        timeoutMs: 6000,
        accept: 'text/plain,*/*;q=0.8',
        uaSeed: 2
      });
    }

    // Also try alternate www. <-> apex if both initial probes failed outright
    if (!homeRes.ok && !effectiveRobotsRes.ok && Date.now() < globalDeadline) {
      const host = parsedTarget.hostname;
      const altHost = host.startsWith('www.') ? host.slice(4) : `www.${host}`;
      if (!/^(?:localhost|127\.0\.0\.1|\d+\.\d+\.\d+\.\d+)$/i.test(host)) {
        const altOrigin = `${parsedTarget.protocol}//${altHost}${parsedTarget.port ? ':' + parsedTarget.port : ''}`;
        const [altRobots, altHome] = await Promise.all([
          safeFetchBuffer(`${altOrigin}/robots.txt`, { timeoutMs: 6000, accept: 'text/plain,*/*;q=0.8', uaSeed: 2 }),
          safeFetchBuffer(`${altOrigin}${parsedTarget.pathname}${parsedTarget.search}`, {
            timeoutMs: 7000,
            accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
            uaSeed: 0
          })
        ]);
        if (altHome.ok || altRobots.ok) {
          canonicalOrigin = altOrigin;
          robotsTxtUrl = `${canonicalOrigin}/robots.txt`;
          if (altRobots.ok) effectiveRobotsRes = altRobots;
          if (altHome.ok) {
            homepageHtml = decodeSitemapBuffer(altHome.buffer, altHome.contentType, altHome.finalUrl);
            homepageError = null;
          }
        }
      }
    }

    if (effectiveRobotsRes.ok && effectiveRobotsRes.buffer.length > 0) {
      const robotsText = effectiveRobotsRes.buffer.toString('utf-8');
      if (!/<!doctype html|<html[\s>]/i.test(robotsText.slice(0, 500))) {
        robotsTxtFound = true;
        const parsedRobots = parseRobotsTxt(robotsText, canonicalOrigin);
        robotsSitemaps = parsedRobots.sitemaps;
        robotsStats = {
          disallowCount: parsedRobots.disallowCount,
          allowCount: parsedRobots.allowCount
        };
        for (const smUrl of robotsSitemaps) {
          probedPaths.push(smUrl);
          enqueueSitemap(smUrl, 'robots.txt');
        }
      }
    }

    // Check HTML <link rel="sitemap">
    if (homepageHtml) {
      const htmlSitemaps = extractHtmlSitemapLinks(homepageHtml, canonicalOrigin);
      for (const smUrl of htmlSitemaps) {
        probedPaths.push(smUrl);
        enqueueSitemap(smUrl, 'html-link');
      }
    }

    // Process sitemaps declared in robots.txt / HTML first
    if (hasQueuedSitemaps()) {
      emitProgress('sitemaps', robotsTxtUrl, true);
      await processQueue(6);
    }

    // STEP 3: Probe standard sitemap paths if nothing valid found yet
    if (allUrls.length === 0 && Date.now() < globalDeadline) {
      const candidates = COMMON_SITEMAP_PATHS
        .map(p => `${canonicalOrigin}${p}`)
        .filter(u => !visitedSitemaps.has(u));

      const probeResults = await runWithConcurrency(candidates, 6, async (candidateUrl, i) => {
        if (Date.now() >= globalDeadline) return null;
        probedPaths.push(candidateUrl);
        visitedSitemaps.add(candidateUrl);
        const res = await safeFetchBuffer(candidateUrl, {
          timeoutMs: Math.min(7000, Math.max(2000, globalDeadline - Date.now())),
          uaSeed: i
        });
        if (!res.ok) return null;
        const decoded = decodeSitemapBuffer(res.buffer, res.contentType, res.finalUrl || candidateUrl);
        const parsed = parseSitemapContent(decoded, res.finalUrl || candidateUrl, res.contentType);
        if (parsed.type === 'index' || parsed.type === 'urlset' || parsed.type === 'txt' || parsed.type === 'feed') {
          return { url: candidateUrl, res, parsed };
        }
        return null;
      });

      for (const hit of probeResults) {
        if (!hit) continue;
        if (hit.parsed.type === 'index') {
          sitemapsDiscovered.push({
            url: hit.url,
            finalUrl: hit.res.finalUrl || hit.url,
            discoveredVia: 'standard-probe',
            type: 'index',
            status: hit.res.status,
            urlCount: 0,
            childCount: hit.parsed.childSitemaps.length,
            sizeBytes: hit.res.sizeBytes,
            contentType: hit.res.contentType,
            error: null
          });
          for (const child of hit.parsed.childSitemaps) {
            enqueueSitemap(child.loc, `index:${hit.url}`);
          }
        } else {
          const beforeCount = allUrls.length;
          addUrls(hit.parsed.urls, hit.url, hit.parsed.type === 'feed' ? 'feed' : 'xml-sitemap');
          sitemapsDiscovered.push({
            url: hit.url,
            finalUrl: hit.res.finalUrl || hit.url,
            discoveredVia: 'standard-probe',
            type: hit.parsed.type,
            status: hit.res.status,
            urlCount: hit.parsed.urls.length,
            uniqueAdded: allUrls.length - beforeCount,
            childCount: 0,
            sizeBytes: hit.res.sizeBytes,
            contentType: hit.res.contentType,
            truncated: Boolean(hit.res.truncated),
            error: null
          });
        }
      }

      if (allUrls.length > 0) {
        emitProgress('sitemaps', canonicalOrigin, true);
      }
      if (hasQueuedSitemaps() && allUrls.length < maxUrls) {
        emitProgress('sitemaps', canonicalOrigin, true);
        await processQueue(6);
      }
    }
  }

  // STEP 4: Multi-Layer Fallback Discovery (when no XML sitemap exists)
  //   4a) HTML Internal Link Crawl (SSR / static sites with <a href>)
  //   4b) RSS / Atom Feed Autodiscovery & Web App Manifest (manifest.json)
  //   4c) Universal SPA JS Router & Manifest Discovery (additive — runs even on hybrid SSR+SPA sites!)
  //   5)  Public Internet Archive CDX Fallback (last resort when live site blocks direct fetch or exposes nothing)
  const hasXmlSitemap = allUrls.length > 0;
  let usedHtmlFallback = false;
  let usedFeedDiscovery = false;
  let usedSpaDiscovery = false;
  let usedArchiveFallback = false;
  let spaRoutesCount = 0;
  let spaDynamicRoutesCount = 0;
  let spaBundlesScanned = 0;
  let archiveUrlsCount = 0;

  if (!hasXmlSitemap && includeHtmlFallback && Date.now() < globalDeadline) {
    const startPage = `${canonicalOrigin}${isDirectSitemap ? '/' : parsedTarget.pathname}`;
    let seedHtml = homepageHtml;
    if (!seedHtml) {
      const seedRes = await safeFetchBuffer(startPage, {
        timeoutMs: 8000,
        accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        uaSeed: 0
      });
      if (seedRes.ok && seedRes.buffer.length > 0) {
        seedHtml = decodeSitemapBuffer(seedRes.buffer, seedRes.contentType, seedRes.finalUrl);
        homepageError = null;
      } else if (seedRes.error) {
        homepageError = seedRes.error;
      }
    }

    // 4a) HTML Internal Link Crawl
    if (seedHtml && /<(?:a|area)\b[^>]*\bhref/i.test(seedHtml)) {
      usedHtmlFallback = true;
      const crawledPages = new Set([startPage]);
      const crawlQueue = [];
      const htmlLimit = maxFallbackPages;

      addUrls([{ loc: startPage, lastmod: null, changefreq: null, priority: null, imagesCount: 0, alternatesCount: 0 }], startPage, 'html-crawl');
      const rootLinks = extractSameOriginLinks(seedHtml, startPage, canonicalOrigin);
      addUrls(rootLinks.map(loc => ({ loc })), startPage, 'html-crawl');
      for (const link of rootLinks) {
        if (!crawledPages.has(link) && crawledPages.size < htmlLimit) {
          crawledPages.add(link);
          crawlQueue.push(link);
        }
      }

      while (crawlQueue.length > 0 && Date.now() < globalDeadline && allUrls.length < maxUrls) {
        const batch = crawlQueue.splice(0, 8);
        await Promise.all(
          batch.map(async (pageUrl, idx) => {
            if (Date.now() >= globalDeadline) return;
            const res = await safeFetchBuffer(pageUrl, {
              timeoutMs: Math.min(5000, Math.max(1500, globalDeadline - Date.now())),
              accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
              uaSeed: idx
            });
            if (!res.ok || !/text\/html|xhtml/i.test(res.contentType || '')) return;
            const html = decodeSitemapBuffer(res.buffer, res.contentType, res.finalUrl || pageUrl);
            const links = extractSameOriginLinks(html, res.finalUrl || pageUrl, canonicalOrigin);
            addUrls(links.map(loc => ({ loc })), pageUrl, 'html-crawl');
            for (const link of links) {
              if (!crawledPages.has(link) && crawledPages.size < htmlLimit) {
                crawledPages.add(link);
                crawlQueue.push(link);
              }
            }
          })
        );
      }

      sitemapsDiscovered.push({
        url: startPage,
        finalUrl: startPage,
        discoveredVia: 'html-fallback',
        type: 'html-crawl',
        status: 200,
        urlCount: allUrls.length,
        uniqueAdded: allUrls.length,
        childCount: 0,
        sizeBytes: 0,
        contentType: 'text/html',
        error: null
      });
    }

    // 4b) RSS / Atom Feed Autodiscovery + Web App Manifest shortcuts (in parallel)
    if (Date.now() < globalDeadline) {
      const feedCandidates = [
        ...extractFeedLinks(seedHtml, startPage, canonicalOrigin),
        `${canonicalOrigin}/feed`,
        `${canonicalOrigin}/feed.xml`,
        `${canonicalOrigin}/rss.xml`,
        `${canonicalOrigin}/atom.xml`,
        `${canonicalOrigin}/index.xml`
      ];
      const uniqueFeeds = Array.from(new Set(feedCandidates)).slice(0, 6);
      const manifestUrl = extractManifestUrl(seedHtml, startPage, canonicalOrigin);

      await Promise.all([
        runWithConcurrency(uniqueFeeds, 4, async (feedUrl, idx) => {
          if (Date.now() >= globalDeadline) return;
          const res = await safeFetchBuffer(feedUrl, {
            timeoutMs: Math.min(4500, Math.max(1500, globalDeadline - Date.now())),
            accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9',
            uaSeed: idx
          });
          if (!res.ok || res.buffer.length === 0) return;
          const body = decodeSitemapBuffer(res.buffer, res.contentType, res.finalUrl || feedUrl);
          const parsed = parseSitemapContent(body, res.finalUrl || feedUrl, res.contentType);
          if (parsed.type === 'feed' || parsed.type === 'urlset') {
            usedFeedDiscovery = true;
            const before = allUrls.length;
            addUrls(parsed.urls, feedUrl, 'feed');
            sitemapsDiscovered.push({
              url: feedUrl,
              finalUrl: res.finalUrl || feedUrl,
              discoveredVia: 'feed-autodiscovery',
              type: parsed.type,
              status: res.status,
              urlCount: parsed.urls.length,
              uniqueAdded: allUrls.length - before,
              childCount: 0,
              sizeBytes: res.sizeBytes,
              contentType: res.contentType,
              error: null
            });
          }
        }),
        (async () => {
          if (!manifestUrl || Date.now() >= globalDeadline) return;
          const res = await safeFetchBuffer(manifestUrl, {
            timeoutMs: 3500,
            maxBytes: 512 * 1024,
            accept: 'application/manifest+json, application/json;q=0.9'
          });
          if (!res.ok || res.buffer.length === 0) return;
          try {
            const manifest = JSON.parse(res.buffer.toString('utf-8'));
            const manifestPaths = [];
            if (typeof manifest.start_url === 'string') manifestPaths.push(manifest.start_url);
            if (Array.isArray(manifest.shortcuts)) {
              for (const sc of manifest.shortcuts) {
                if (typeof sc?.url === 'string') manifestPaths.push(sc.url);
              }
            }
            for (const rawP of manifestPaths) {
              try {
                const resolved = new URL(rawP, canonicalOrigin);
                if (resolved.origin === canonicalOrigin && !STATIC_SKIP_EXT.test(resolved.pathname)) {
                  addUrls([{ loc: resolved.href }], manifestUrl, 'html-crawl');
                }
              } catch { }
            }
          } catch { }
        })()
      ]);
    }

    // 4c) Universal SPA JS Router & Manifest Discovery (runs additively even on hybrid SSR+SPA sites!)
    if (seedHtml && Date.now() < globalDeadline && allUrls.length < maxUrls) {
      const scriptUrls = extractSpaScriptUrls(seedHtml, startPage, canonicalOrigin);
      const nextManifestUrl = extractNextBuildManifestUrl(seedHtml, canonicalOrigin);
      if (nextManifestUrl && !scriptUrls.includes(nextManifestUrl)) {
        scriptUrls.unshift(nextManifestUrl);
      }

      const spaRouteMap = new Map();
      const pendingVerifyRoutes = new Map(); // path -> { path, sourceUrl }
      const isPerRouteChunkApp = /\/_next\/static\/|\/_nuxt\/|\/_app\/immutable\/|\/build\/|self\.__next_f/i.test(seedHtml);
      const probedRoutePages = new Set([startPage.replace(/\/+$/, '') || canonicalOrigin]);

      const mergeSpaRoutes = (routes, sourceUrl) => {
        let added = 0;
        for (const r of routes) {
          const fullUrl = `${canonicalOrigin}${r.path}`;
          if (r.needsVerify) {
            if (!spaRouteMap.has(fullUrl) && !pendingVerifyRoutes.has(fullUrl) && !r.isDynamic) {
              pendingVerifyRoutes.set(fullUrl, { path: r.path, fullUrl, sourceUrl });
            }
            continue;
          }
          const prev = spaRouteMap.get(fullUrl);
          if (!prev) {
            spaRouteMap.set(fullUrl, { loc: fullUrl, isDynamic: r.isDynamic, sourceUrl, fromRouter: r.fromRouter });
            added++;
            if (isPerRouteChunkApp && !r.isDynamic && !pendingVerifyRoutes.has(fullUrl)) {
              pendingVerifyRoutes.set(fullUrl, { path: r.path, fullUrl, sourceUrl });
            }
          } else if (r.fromRouter && !prev.fromRouter) {
            prev.fromRouter = true;
            prev.sourceUrl = sourceUrl;
          }
        }
        return added;
      };

      // Scan inline scripts first
      for (const inlineCode of extractInlineScripts(seedHtml)) {
        const inlineRoutes = extractSpaRoutesFromJs(inlineCode);
        if (inlineRoutes.length > 0) {
          mergeSpaRoutes(inlineRoutes, `${startPage}#inline-script`);
        }
      }

      // Fetch all same-apex entry JS bundles in parallel
      const fetchedScripts = new Set();
      const lazyCandidates = [];
      const entryBatch = scriptUrls;
      await runWithConcurrency(entryBatch, 8, async (jsUrl, idx) => {
        if (Date.now() >= globalDeadline) return;
        fetchedScripts.add(jsUrl);
        const res = await safeFetchBuffer(jsUrl, {
          timeoutMs: Math.min(8000, Math.max(2000, globalDeadline - Date.now())),
          maxBytes: 8 * 1024 * 1024,
          accept: 'application/javascript, text/javascript, */*;q=0.8',
          uaSeed: idx
        });
        if (!res.ok || res.buffer.length === 0) return;
        spaBundlesScanned++;
        const jsText = decodeSitemapBuffer(res.buffer, res.contentType, res.finalUrl || jsUrl);
        if (/<!doctype html|<html[\s>]/i.test(jsText.slice(0, 300))) return;

        const routes = extractSpaRoutesFromJs(jsText);
        if (routes.length > 0) {
          const added = mergeSpaRoutes(routes, jsUrl);
          sitemapsDiscovered.push({
            url: jsUrl,
            finalUrl: res.finalUrl || jsUrl,
            discoveredVia: 'spa-bundle',
            type: 'spa-bundle',
            status: res.status,
            urlCount: routes.length,
            uniqueAdded: added,
            childCount: 0,
            sizeBytes: res.sizeBytes,
            contentType: res.contentType,
            error: null
          });
        }

        // Always gather high-signal lazy route/manifest chunk URLs
        for (const chunkUrl of extractCandidateRouteChunkUrls(jsText, res.finalUrl || jsUrl, canonicalOrigin)) {
          if (!fetchedScripts.has(chunkUrl) && !lazyCandidates.includes(chunkUrl)) {
            lazyCandidates.push(chunkUrl);
          }
        }
      });

      // Lazy-chunk pass in deterministic sorted order
      if (lazyCandidates.length > 0 && Date.now() < globalDeadline) {
        lazyCandidates.sort((a, b) => a.localeCompare(b));
        await runWithConcurrency(lazyCandidates, 6, async (jsUrl, idx) => {
          if (Date.now() >= globalDeadline) return;
          fetchedScripts.add(jsUrl);
          const res = await safeFetchBuffer(jsUrl, {
            timeoutMs: Math.min(6000, Math.max(2000, globalDeadline - Date.now())),
            maxBytes: 6 * 1024 * 1024,
            accept: 'application/javascript, text/javascript, */*;q=0.8',
            uaSeed: idx
          });
          if (!res.ok || res.buffer.length === 0) return;
          spaBundlesScanned++;
          const jsText = decodeSitemapBuffer(res.buffer, res.contentType, res.finalUrl || jsUrl);
          if (/<!doctype html|<html[\s>]/i.test(jsText.slice(0, 300))) return;

          const routes = extractSpaRoutesFromJs(jsText);
          if (routes.length > 0) {
            const added = mergeSpaRoutes(routes, jsUrl);
            sitemapsDiscovered.push({
              url: jsUrl,
              finalUrl: res.finalUrl || jsUrl,
              discoveredVia: 'spa-lazy-chunk',
              type: 'spa-bundle',
              status: res.status,
              urlCount: routes.length,
              uniqueAdded: added,
              childCount: 0,
              sizeBytes: res.sizeBytes,
              contentType: res.contentType,
              error: null
            });
          }
        });
      }

      // Recursive live HTTP verification & per-route chunk BFS (handles Next.js App Router,
      // Nuxt, SvelteKit, Remix, Astro, and pathname-guarded portals with zero false positives!)
      const extractHtmlTitle = (htmlStr) => {
        const tm = htmlStr && htmlStr.match(/<title[^>]*>([^<]{1,160})<\/title>/i);
        return tm ? decodeXmlEntities(tm[1].trim()) : null;
      };
      const isNotFoundHtml = (htmlStr) => {
        if (!htmlStr) return true;
        if (htmlStr.includes('NEXT_HTTP_ERROR_FALLBACK;404')) return true;
        const title = extractHtmlTitle(htmlStr) || '';
        return /\b404\b.*(?:not found|page)|page could not be found/i.test(title);
      };

      const verifyQueue = Array.from(pendingVerifyRoutes.values()).sort((a, b) => a.fullUrl.localeCompare(b.fullUrl));
      let verifyHead = 0;
      const queuedVerifySet = new Set(verifyQueue.map(v => v.fullUrl));

      while (!isAborted() && verifyHead < verifyQueue.length && Date.now() < globalDeadline) {
        const batch = [];
        while (batch.length < 6 && verifyHead < verifyQueue.length) {
          const cand = verifyQueue[verifyHead++];
          const normKey = cand.fullUrl.replace(/\/+$/, '');
          if (probedRoutePages.has(normKey)) continue;
          probedRoutePages.add(normKey);
          batch.push(cand);
        }
        if (batch.length === 0) break;

        await Promise.all(
          batch.map(async (cand, idx) => {
            if (isAborted() || Date.now() >= globalDeadline) return;
            const res = await safeFetchBuffer(cand.fullUrl, {
              timeoutMs: Math.min(8000, Math.max(2000, globalDeadline - Date.now())),
              accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
              uaSeed: idx,
              retries: 1
            });
            if (!res.ok || !/text\/html|xhtml/i.test(res.contentType || '')) return;
            const pageHtml = decodeSitemapBuffer(res.buffer, res.contentType, res.finalUrl || cand.fullUrl);
            if (isNotFoundHtml(pageHtml)) return;

            const title = extractHtmlTitle(pageHtml);
            if (!spaRouteMap.has(cand.fullUrl)) {
              spaRouteMap.set(cand.fullUrl, {
                loc: cand.fullUrl,
                isDynamic: false,
                sourceUrl: cand.sourceUrl,
                fromRouter: true,
                title
              });
            } else if (title && !spaRouteMap.get(cand.fullUrl).title) {
              spaRouteMap.get(cand.fullUrl).title = title;
            }

            // Follow any newly revealed HTML links inside this verified page
            if (isPerRouteChunkApp) {
              const pageLinks = extractSameOriginLinks(pageHtml, res.finalUrl || cand.fullUrl, canonicalOrigin);
              for (const link of pageLinks) {
                try {
                  const u = new URL(link);
                  const cleanPath = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') : '/';
                  const key = `${canonicalOrigin}${cleanPath}`;
                  if (!spaRouteMap.has(key)) {
                    spaRouteMap.set(key, { loc: key, isDynamic: false, sourceUrl: cand.fullUrl, fromRouter: false });
                  }
                  if (!probedRoutePages.has(key.replace(/\/+$/, '')) && !queuedVerifySet.has(key)) {
                    queuedVerifySet.add(key);
                    verifyQueue.push({ path: cleanPath, fullUrl: key, sourceUrl: cand.fullUrl });
                  }
                } catch {}
              }

              // Scan newly discovered route-specific JS chunks (skipping already-scanned chunks)
              const pageScripts = extractSpaScriptUrls(pageHtml, res.finalUrl || cand.fullUrl, canonicalOrigin)
                .filter(s => !fetchedScripts.has(s) && !/polyfills-|webpack-|framework-|main-app-/i.test(s));
              for (const jsUrl of pageScripts) {
                if (isAborted() || Date.now() >= globalDeadline) break;
                fetchedScripts.add(jsUrl);
                const jsRes = await safeFetchBuffer(jsUrl, {
                  timeoutMs: Math.min(6000, Math.max(2000, globalDeadline - Date.now())),
                  maxBytes: 6 * 1024 * 1024,
                  accept: 'application/javascript, text/javascript, */*;q=0.8',
                  retries: 1
                });
                if (!jsRes.ok || jsRes.buffer.length === 0) continue;
                spaBundlesScanned++;
                const jsText = decodeSitemapBuffer(jsRes.buffer, jsRes.contentType, jsRes.finalUrl || jsUrl);
                if (/<!doctype html|<html[\s>]/i.test(jsText.slice(0, 300))) continue;
                const found = extractSpaRoutesFromJs(jsText);
                if (found.length > 0) {
                  let newFromChunk = 0;
                  for (const r of found) {
                    const key = `${canonicalOrigin}${r.path}`;
                    if (r.needsVerify) {
                      if (!r.isDynamic && !probedRoutePages.has(key.replace(/\/+$/, '')) && !queuedVerifySet.has(key)) {
                        queuedVerifySet.add(key);
                        verifyQueue.push({ path: r.path, fullUrl: key, sourceUrl: jsUrl });
                      }
                    } else if (!spaRouteMap.has(key)) {
                      spaRouteMap.set(key, { loc: key, isDynamic: r.isDynamic, sourceUrl: jsUrl, fromRouter: r.fromRouter });
                      newFromChunk++;
                      if (!r.isDynamic && !probedRoutePages.has(key.replace(/\/+$/, '')) && !queuedVerifySet.has(key)) {
                        queuedVerifySet.add(key);
                        verifyQueue.push({ path: r.path, fullUrl: key, sourceUrl: jsUrl });
                      }
                    }
                  }
                  if (newFromChunk > 0 || found.length > 0) {
                    sitemapsDiscovered.push({
                      url: jsUrl,
                      finalUrl: jsRes.finalUrl || jsUrl,
                      discoveredVia: 'spa-route-chunk',
                      type: 'spa-bundle',
                      status: jsRes.status,
                      urlCount: found.length,
                      uniqueAdded: newFromChunk,
                      childCount: 0,
                      sizeBytes: jsRes.sizeBytes,
                      contentType: jsRes.contentType,
                      error: null
                    });
                  }
                }
              }
            }
          })
        );
        emitProgress('spa', canonicalOrigin);
      }

      if (spaRouteMap.size > 0) {
        usedSpaDiscovery = true;
        if (!spaRouteMap.has(`${canonicalOrigin}/`)) {
          spaRouteMap.set(`${canonicalOrigin}/`, { loc: `${canonicalOrigin}/`, isDynamic: false, sourceUrl: startPage, fromRouter: true });
        }
        for (const item of spaRouteMap.values()) {
          if (item.isDynamic) spaDynamicRoutesCount++;
          addUrls([{ loc: item.loc, isDynamic: item.isDynamic, title: item.title || null }], item.sourceUrl, 'spa-bundle');
        }
        spaRoutesCount = spaRouteMap.size;
      }
    }

    // STEP 4.5: Cloud-IP Edge Mirror Fallback (runs ONLY when direct fetches returned 0 URLs, e.g. Vercel AWS IP blocked)
    if (allUrls.length === 0 && !isAborted() && Date.now() < globalDeadline) {
      let host = '';
      try { host = new URL(canonicalOrigin).hostname; } catch {}
      const baseApex = getBaseDomain(host);
      const isLocalTarget = /^(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\d+\.\d+\.\d+\.\d+)$/i.test(host);

      if (!isLocalTarget && baseApex) {
        const mirrorRobotsUrl = `https://r.jina.ai/${canonicalOrigin}/robots.txt`;
        const mirrorHomeUrl = `https://r.jina.ai/${canonicalOrigin}/`;
        const [mrRes, mhRes] = await Promise.all([
          safeFetchBuffer(mirrorRobotsUrl, {
            timeoutMs: Math.min(7000, Math.max(2000, globalDeadline - Date.now())),
            accept: 'text/plain,*/*;q=0.8',
            retries: 0
          }),
          safeFetchBuffer(mirrorHomeUrl, {
            timeoutMs: Math.min(8000, Math.max(2000, globalDeadline - Date.now())),
            accept: 'text/plain,text/markdown,*/*;q=0.8',
            retries: 0
          })
        ]);

        if (mrRes.ok && mrRes.buffer.length > 0) {
          const robotsMirrorText = mrRes.buffer.toString('utf-8');
          const parsedMirrorRobots = parseRobotsTxt(robotsMirrorText, canonicalOrigin);
          if (parsedMirrorRobots.sitemaps.length > 0) {
            robotsTxtFound = true;
            robotsSitemaps = parsedMirrorRobots.sitemaps;
            for (const smUrl of parsedMirrorRobots.sitemaps) {
              enqueueSitemap(smUrl, 'robots-mirror');
            }
            if (hasQueuedSitemaps()) {
              await processQueue(6);
            }
          }
        }

        // Extract authentic same-apex URLs from mirrored homepage if still 0 URLs
        if (allUrls.length === 0 && mhRes.ok && mhRes.buffer.length > 0) {
          const mdText = mhRes.buffer.toString('utf-8');
          const mdLinks = [];
          const seenMd = new Set();
          const urlRe = /https?:\/\/[^\s)"'<>\\]+/gi;
          let um;
          while ((um = urlRe.exec(mdText)) !== null) {
            const rawLink = um[0].replace(/[.,;:]+$/, '');
            try {
              const u = new URL(rawLink);
              if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
              if (!isSameApexHost(u.hostname, baseApex)) continue;
              if (isSkippedTrackerHost(u.hostname)) continue;
              if (STATIC_SKIP_EXT.test(u.pathname)) continue;
              u.hash = '';
              if (!seenMd.has(u.href)) {
                seenMd.add(u.href);
                mdLinks.push(u.href);
              }
            } catch {}
          }
          if (mdLinks.length > 0) {
            usedHtmlFallback = true;
            const before = allUrls.length;
            addUrls(mdLinks.map((loc) => ({ loc })), mirrorHomeUrl, 'html-crawl');
            sitemapsDiscovered.push({
              url: mirrorHomeUrl,
              finalUrl: mirrorHomeUrl,
              discoveredVia: 'edge-mirror',
              type: 'html-crawl',
              status: 200,
              urlCount: mdLinks.length,
              uniqueAdded: allUrls.length - before,
              childCount: 0,
              sizeBytes: mhRes.sizeBytes,
              contentType: mhRes.contentType,
              error: null
            });
          }
        }
      }
    }

    // STEP 5: Public Internet Archive CDX Index Fallback (last resort when live site yielded 0 URLs — e.g. strict WAF/403)
    if (allUrls.length === 0 && Date.now() < globalDeadline) {
      let host = '';
      try { host = new URL(canonicalOrigin).hostname; } catch { }
      const baseApex = getBaseDomain(host);
      const archiveRes = await fetchWaybackArchiveUrls(
        host,
        baseApex,
        Math.min(12000, Math.max(2500, globalDeadline - Date.now())),
        Number.isFinite(maxUrls) ? Math.min(5000, maxUrls) : 5000
      );
      if (archiveRes.ok && archiveRes.urls.length > 0) {
        usedArchiveFallback = true;
        const before = allUrls.length;
        addUrls(archiveRes.urls, archiveRes.cdxUrl, 'wayback-cdx');
        archiveUrlsCount = allUrls.length - before;
        sitemapsDiscovered.push({
          url: archiveRes.cdxUrl,
          finalUrl: archiveRes.cdxUrl,
          discoveredVia: 'wayback-archive',
          type: 'archive-cdx',
          status: 200,
          urlCount: archiveRes.urls.length,
          uniqueAdded: archiveUrlsCount,
          childCount: 0,
          sizeBytes: 0,
          contentType: 'application/json',
          error: null
        });
      }
    }
  }

  // Sort URLs & discovered sources stably for 100% deterministic presentation
  allUrls.sort((a, b) => a.loc.localeCompare(b.loc));
  sitemapsDiscovered.sort((a, b) => a.url.localeCompare(b.url) || a.discoveredVia.localeCompare(b.discoveredVia));

  // Build section summaries
  const sectionCounts = new Map();
  let maxDepth = 0;
  let withLastmod = 0;
  let withPriority = 0;
  let withChangefreq = 0;
  let totalImages = 0;
  for (const u of allUrls) {
    sectionCounts.set(u.section, (sectionCounts.get(u.section) || 0) + 1);
    if (u.depth > maxDepth) maxDepth = u.depth;
    if (u.lastmod) withLastmod++;
    if (u.priority) withPriority++;
    if (u.changefreq) withChangefreq++;
    totalImages += u.imagesCount || 0;
  }

  const sections = Array.from(sectionCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const validSitemaps = sitemapsDiscovered.filter(s => s.type !== 'error' && s.type !== 'html' && s.type !== 'unknown');
  const errorSitemaps = sitemapsDiscovered.filter(s => s.type === 'error');

  let status = 'not_found';
  const hasXmlUrls = hasXmlSitemap || allUrls.some(u => u.discoveryMethod === 'xml-sitemap');
  if (allUrls.length > 0 && hasXmlUrls) {
    status = 'found';
  } else if (allUrls.length > 0 && usedSpaDiscovery) {
    status = 'spa_generated';
  } else if (allUrls.length > 0 && usedFeedDiscovery && !usedHtmlFallback) {
    status = 'feed_discovered';
  } else if (allUrls.length > 0 && usedHtmlFallback) {
    status = 'html_fallback';
  } else if (allUrls.length > 0 && usedArchiveFallback) {
    status = 'archive_discovered';
  } else if (validSitemaps.length > 0) {
    status = 'found_empty';
  } else if (homepageError && !robotsTxtFound && sitemapsDiscovered.length === 0) {
    status = 'failed';
  }

  const shouldBuildTree = options.buildTree !== false;
  const treeResult = shouldBuildTree ? buildUrlTree(allUrls) : { tree: null, truncated: false, nodeCount: 0 };

  return {
    targetUrl,
    canonicalOrigin,
    status,
    error: status === 'failed' ? homepageError : null,
    notice:
      status === 'spa_generated'
        ? `No XML sitemap was published on ${canonicalOrigin}. Discovered ${allUrls.length.toLocaleString()} authentic URLs${usedHtmlFallback ? ' (HTML crawl + JS router bundles)' : ` from ${spaBundlesScanned} live JavaScript bundle(s)`}${spaDynamicRoutesCount > 0 ? ` (${spaDynamicRoutesCount} dynamic templates)` : ''}. Export as XML to generate a ready-to-use sitemap.xml.`
        : status === 'feed_discovered'
          ? `No XML sitemap was published on ${canonicalOrigin}. Discovered ${allUrls.length.toLocaleString()} authentic URLs via RSS/Atom feed autodiscovery.`
          : status === 'archive_discovered'
            ? `Live site ${canonicalOrigin} did not expose a sitemap or readable HTML (e.g. bot protection). Discovered ${allUrls.length.toLocaleString()} public historical/indexed URLs via the Internet Archive CDX index.`
            : status === 'html_fallback'
              ? `No XML sitemap was published on ${canonicalOrigin}. Discovered ${allUrls.length.toLocaleString()} authentic URLs via internal HTML link crawl${usedFeedDiscovery ? ' and RSS/Atom feeds' : ''}.`
              : status === 'not_found'
                ? `No XML sitemap, HTML links, JS routes, feeds, or indexed archive pages were found on ${canonicalOrigin} after checking robots.txt and ${probedPaths.length} standard paths.${homepageError ? ` (Direct response: ${homepageError})` : ''}`
                : status === 'found_empty'
                  ? `Sitemap file was found, but it contained no URL entries.`
                  : null,
    durationMs: Date.now() - startTime,
    robotsTxt: {
      url: robotsTxtUrl,
      found: robotsTxtFound,
      sitemaps: robotsSitemaps,
      disallowCount: robotsStats.disallowCount,
      allowCount: robotsStats.allowCount
    },
    probedPaths,
    sitemaps: sitemapsDiscovered,
    sections,
    urls: allUrls,
    tree: treeResult.tree,
    stats: {
      totalUrls: allUrls.length,
      totalSitemaps: validSitemaps.length,
      totalSourcesChecked: sitemapsDiscovered.length,
      sectionsCount: sections.length,
      maxDepth,
      withLastmod,
      withPriority,
      withChangefreq,
      totalImages,
      duplicatesRemoved,
      truncated,
      treeTruncated: treeResult.truncated,
      errorsCount: errorSitemaps.length,
      usedHtmlFallback,
      usedFeedDiscovery,
      usedSpaDiscovery,
      usedArchiveFallback,
      spaRoutesCount,
      spaDynamicRoutesCount,
      spaBundlesScanned,
      archiveUrlsCount
    }
  };
}

const HAR_SKIP_TRACKER_DOMAINS = [
  'google-analytics.com', 'googletagmanager.com', 'doubleclick.net', 'googlesyndication.net',
  'googlesyndication.com', 'googleadservices.com', 'facebook.net', 'connect.facebook.net',
  'analytics.tiktok.com', 'clarity.ms', 'hotjar.com', 'hotjar.io', 'segment.io',
  'mixpanel.com', 'amplitude.com', 'fullstory.com', 'logrocket.io', 'sentry.io',
  'fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com', 'unpkg.com',
  'jsdelivr.net', 'cookielaw.org', 'onetrust.com', 'cookiebot.com', 'challenges.cloudflare.com',
  'recaptcha.net', 'hcaptcha.com'
];

function isSkippedTrackerHost(hostname = '') {
  const h = String(hostname || '').toLowerCase();
  return HAR_SKIP_TRACKER_DOMAINS.some((d) => h === d || h.endsWith('.' + d));
}

function decodeHarResponseContent(content) {
  if (!content || typeof content.text !== 'string' || !content.text.length) return '';
  const encoding = String(content.encoding || '').toLowerCase();
  const mimeType = String(content.mimeType || '');
  if (encoding === 'base64') {
    try {
      const buf = Buffer.from(content.text, 'base64');
      return decodeSitemapBuffer(buf, mimeType, '');
    } catch {
      return '';
    }
  }
  return content.text;
}

/**
 * Extracts XML sitemaps, visited page URLs, and (optionally) same-origin HTML links
 * from a recorded Browser/Proxy HAR (.har) file.
 *
 * 100% Local-First & In-Memory. Never reads Authorization, Cookie, or POST request secrets.
 */
export function extractSitemapFromHar(harData, sourceFileName = 'capture.har', options = {}) {
  const startTime = Date.now();
  const includeCapturedHtmlLinks = options.includeCapturedHtmlLinks !== false;
  // Uncapped by default so zero HAR URLs are ever dropped silently
  const rawMax = Number(options.maxUrls);
  const maxUrls = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : Infinity;

  if (!harData || typeof harData !== 'object' || !harData.log || !Array.isArray(harData.log.entries)) {
    throw new Error('Invalid .har file: expected JSON with "log.entries" array.');
  }

  const entries = harData.log.entries;
  const pages = Array.isArray(harData.log.pages) ? harData.log.pages : [];

  // Identify primary origin & apex domain from log.pages[] or first HTML document entry
  let canonicalOrigin = '';
  for (const pg of pages) {
    const candidate = pg?.title || pg?.id || '';
    if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate)) {
      try {
        const u = new URL(candidate);
        if (!isSkippedTrackerHost(u.hostname)) {
          canonicalOrigin = u.origin;
          break;
        }
      } catch { }
    }
  }
  if (!canonicalOrigin) {
    for (const entry of entries) {
      const reqUrl = entry?.request?.url || '';
      const mime = String(entry?.response?.content?.mimeType || '').toLowerCase();
      if (!/^https?:\/\//i.test(reqUrl)) continue;
      if (mime.includes('text/html') || entry?._resourceType === 'document') {
        try {
          const u = new URL(reqUrl);
          if (!isSkippedTrackerHost(u.hostname)) {
            canonicalOrigin = u.origin;
            break;
          }
        } catch { }
      }
    }
  }
  if (!canonicalOrigin) {
    for (const entry of entries) {
      const reqUrl = entry?.request?.url || '';
      if (!/^https?:\/\//i.test(reqUrl)) continue;
      try {
        const u = new URL(reqUrl);
        if (!isSkippedTrackerHost(u.hostname) && !STATIC_SKIP_EXT.test(u.pathname)) {
          canonicalOrigin = u.origin;
          break;
        }
      } catch { }
    }
  }

  let baseApex = '';
  try {
    baseApex = canonicalOrigin ? getBaseDomain(new URL(canonicalOrigin).hostname) : '';
  } catch { }

  const targetUrl = canonicalOrigin || `har://${sourceFileName}`;

  // Richer metadata sources win on discoveryMethod while merging all non-null metadata fields
  const methodRank = {
    'xml-sitemap': 5,
    'feed': 4,
    'har-page': 3,
    'har-redirect': 2,
    'har-referer': 2,
    'har-html-link': 1
  };
  const urlMap = new Map();
  const subdomainsSet = new Set();
  let duplicatesRemoved = 0;
  let truncated = false;
  let xmlUrlsCount = 0;
  let visitedPagesCount = 0;
  let htmlLinksCount = 0;
  let refererPagesCount = 0;
  let redirectUrlsCount = 0;
  const sitemapsDiscovered = [];
  const robotsSitemaps = [];
  let robotsTxtFound = false;
  let robotsTxtUrl = canonicalOrigin ? `${canonicalOrigin}/robots.txt` : 'robots.txt';
  let robotsStats = { disallowCount: 0, allowCount: 0 };

  const upsertUrl = (entry, sourceSitemap, discoveryMethod) => {
    if (!entry?.loc) return false;
    let cleanLoc = entry.loc;
    let host = '';
    try {
      const u = new URL(entry.loc);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      u.hash = '';
      cleanLoc = u.href;
      host = u.hostname.toLowerCase();
    } catch {
      return false;
    }
    if (host && (!baseApex || isSameApexHost(host, baseApex))) {
      subdomainsSet.add(host);
    }

    const existing = urlMap.get(cleanLoc);
    if (existing) {
      duplicatesRemoved++;
      const incomingRank = methodRank[discoveryMethod] || 0;
      const existingRank = methodRank[existing.discoveryMethod] || 0;
      const merged = mergeUrlMetadata(existing, entry);
      if (incomingRank > existingRank) {
        urlMap.set(cleanLoc, {
          ...enrichUrlEntry({ ...merged, loc: cleanLoc }, sourceSitemap, discoveryMethod)
        });
      } else {
        urlMap.set(cleanLoc, merged);
      }
      return false;
    }

    if (urlMap.size >= maxUrls) {
      truncated = true;
      return false;
    }

    urlMap.set(cleanLoc, enrichUrlEntry({ ...entry, loc: cleanLoc }, sourceSitemap, discoveryMethod));
    return true;
  };

  // Helper: safely read ONLY a specific non-sensitive header (Referer / Location)
  const getSafeHeaderValue = (headersList, targetName) => {
    if (!Array.isArray(headersList)) return '';
    const lower = targetName.toLowerCase();
    for (const h of headersList) {
      if (h && typeof h.name === 'string' && h.name.toLowerCase() === lower) {
        return String(h.value || '').trim();
      }
    }
    return '';
  };

  // 1. Seed from HAR log.pages[] (explicitly navigated pages)
  for (const pg of pages) {
    const candidate = pg?.title || '';
    if (typeof candidate === 'string' && /^https?:\/\//i.test(candidate)) {
      try {
        const u = new URL(candidate);
        if (!isSkippedTrackerHost(u.hostname) && !STATIC_SKIP_EXT.test(u.pathname)) {
          if (upsertUrl({ loc: u.href }, `har:${sourceFileName}`, 'har-page')) {
            visitedPagesCount++;
          }
        }
      } catch { }
    }
  }

  // 2. Inspect every recorded entry (only URL, method, mimeType, status, Referer, Location, content.text — NEVER auth/cookie headers!)
  const uncapturedChildSitemaps = [];
  const seenSitemapUrls = new Set();

  for (const entry of entries) {
    const reqUrl = String(entry?.request?.url || '').trim();
    const reqMethod = String(entry?.request?.method || 'GET').toUpperCase();
    if (!reqUrl || !/^https?:\/\//i.test(reqUrl)) continue;

    let urlObj;
    try {
      urlObj = new URL(reqUrl);
    } catch {
      continue;
    }
    if (isSkippedTrackerHost(urlObj.hostname)) continue;

    // 2a. Capture SPA client-side page routes from Referer header (safe non-secret header)
    const referer = getSafeHeaderValue(entry?.request?.headers, 'referer');
    if (referer && /^https?:\/\//i.test(referer)) {
      try {
        const refObj = new URL(referer);
        if (!isSkippedTrackerHost(refObj.hostname) && isSameApexHost(refObj.hostname, baseApex) && !STATIC_SKIP_EXT.test(refObj.pathname)) {
          if (upsertUrl({ loc: refObj.href }, `har-referer:${sourceFileName}`, 'har-referer')) {
            refererPagesCount++;
          }
        }
      } catch { }
    }

    // 2b. Capture redirect destinations (response.redirectURL & Location header)
    const redirectTarget = String(entry?.response?.redirectURL || '').trim() || getSafeHeaderValue(entry?.response?.headers, 'location');
    if (redirectTarget) {
      try {
        const redObj = new URL(redirectTarget, reqUrl);
        if ((redObj.protocol === 'http:' || redObj.protocol === 'https:') &&
          !isSkippedTrackerHost(redObj.hostname) &&
          isSameApexHost(redObj.hostname, baseApex) &&
          !STATIC_SKIP_EXT.test(redObj.pathname)) {
          if (upsertUrl({ loc: redObj.href }, reqUrl, 'har-redirect')) {
            redirectUrlsCount++;
          }
        }
      } catch { }
    }

    const mimeType = String(entry?.response?.content?.mimeType || '').toLowerCase();
    const statusCode = Number(entry?.response?.status || 0);
    const bodySize = Number(entry?.response?.content?.size || entry?.response?.bodySize || 0);
    const resourceType = String(entry?._resourceType || '').toLowerCase();
    const pathnameLower = urlObj.pathname.toLowerCase();
    const rawBody = decodeHarResponseContent(entry?.response?.content);

    // 2c. robots.txt capture
    if (pathnameLower === '/robots.txt' && rawBody && !/<!doctype html|<html[\s>]/i.test(rawBody.slice(0, 500))) {
      robotsTxtFound = true;
      robotsTxtUrl = reqUrl;
      const parsedRobots = parseRobotsTxt(rawBody, urlObj.origin);
      robotsStats = { disallowCount: parsedRobots.disallowCount, allowCount: parsedRobots.allowCount };
      for (const sm of parsedRobots.sitemaps) {
        if (!robotsSitemaps.includes(sm)) robotsSitemaps.push(sm);
      }
      continue;
    }

    // 2d. Captured XML / Text / Feed Sitemap response body
    const looksLikeSitemap =
      pathnameLower.includes('sitemap') ||
      pathnameLower.endsWith('.xml') ||
      pathnameLower.endsWith('.xml.gz') ||
      mimeType.includes('xml') ||
      (rawBody && /<(?:[a-zA-Z0-9_-]+:)?(?:urlset|sitemapindex)[\s>]/i.test(rawBody.slice(0, 8000)));

    if (looksLikeSitemap && rawBody) {
      const parsed = parseSitemapContent(rawBody, reqUrl, mimeType);
      if (parsed.type === 'index') {
        seenSitemapUrls.add(reqUrl);
        sitemapsDiscovered.push({
          url: reqUrl,
          finalUrl: reqUrl,
          discoveredVia: 'har-capture',
          type: 'index',
          status: statusCode || 200,
          urlCount: 0,
          childCount: parsed.childSitemaps.length,
          sizeBytes: bodySize > 0 ? bodySize : Buffer.byteLength(rawBody, 'utf-8'),
          contentType: mimeType,
          error: null
        });
        for (const child of parsed.childSitemaps) {
          uncapturedChildSitemaps.push(child.loc);
        }
        continue;
      }
      if (parsed.type === 'urlset' || parsed.type === 'txt' || parsed.type === 'feed') {
        seenSitemapUrls.add(reqUrl);
        const before = urlMap.size;
        for (const u of parsed.urls) {
          upsertUrl(u, reqUrl, parsed.type === 'feed' ? 'feed' : 'xml-sitemap');
        }
        xmlUrlsCount += parsed.urls.length;
        sitemapsDiscovered.push({
          url: reqUrl,
          finalUrl: reqUrl,
          discoveredVia: 'har-capture',
          type: parsed.type,
          status: statusCode || 200,
          urlCount: parsed.urls.length,
          uniqueAdded: urlMap.size - before,
          childCount: 0,
          sizeBytes: bodySize > 0 ? bodySize : Buffer.byteLength(rawBody, 'utf-8'),
          contentType: mimeType,
          error: null
        });
        continue;
      }
    }

    // 2e. Captured HTML document navigation pages across ALL same-apex subdomains
    const isHtmlDoc =
      reqMethod === 'GET' &&
      !STATIC_SKIP_EXT.test(urlObj.pathname) &&
      (mimeType.includes('text/html') || mimeType.includes('xhtml') || resourceType === 'document');

    const isSameBrand = !baseApex || isSameApexHost(urlObj.hostname, baseApex);
    if (isHtmlDoc && statusCode < 400 && isSameBrand) {
      if (upsertUrl({ loc: reqUrl }, `har:${sourceFileName}`, 'har-page')) {
        visitedPagesCount++;
      }

      if (includeCapturedHtmlLinks && rawBody && /<(?:a|area|link|meta)\b/i.test(rawBody)) {
        const pageLinks = extractSameOriginLinks(rawBody, reqUrl, urlObj.origin, { matchApex: true });
        for (const link of pageLinks) {
          if (upsertUrl({ loc: link }, reqUrl, 'har-html-link')) {
            htmlLinksCount++;
          }
        }
      }
    }
  }

  // Flag any sitemapindex child URLs AND robots.txt Sitemap URLs not recorded inside this HAR
  const missingIndexChildren = Array.from(new Set(uncapturedChildSitemaps)).filter((u) => !seenSitemapUrls.has(u));
  const missingRobotsSitemaps = Array.from(new Set(robotsSitemaps)).filter(
    (u) => !seenSitemapUrls.has(u) && !missingIndexChildren.includes(u)
  );

  for (const childUrl of missingIndexChildren) {
    sitemapsDiscovered.push({
      url: childUrl,
      finalUrl: childUrl,
      discoveredVia: 'har-index-unfetched',
      type: 'error',
      status: 0,
      urlCount: 0,
      childCount: 0,
      sizeBytes: 0,
      contentType: '',
      error: 'Referenced in captured sitemap index, but not recorded in this .har file.'
    });
  }
  for (const robUrl of missingRobotsSitemaps) {
    sitemapsDiscovered.push({
      url: robUrl,
      finalUrl: robUrl,
      discoveredVia: 'har-robots-unfetched',
      type: 'error',
      status: 0,
      urlCount: 0,
      childCount: 0,
      sizeBytes: 0,
      contentType: '',
      error: 'Declared in captured robots.txt, but not recorded in this .har file.'
    });
  }

  const totalMissingSitemaps = missingIndexChildren.length + missingRobotsSitemaps.length;
  const allUrls = Array.from(urlMap.values()).sort((a, b) => a.loc.localeCompare(b.loc));

  if (allUrls.length > 0 && sitemapsDiscovered.filter((s) => s.type !== 'error').length === 0) {
    sitemapsDiscovered.push({
      url: `har://${sourceFileName}`,
      finalUrl: `har://${sourceFileName}`,
      discoveredVia: 'har-capture',
      type: 'har-pages',
      status: 200,
      urlCount: allUrls.length,
      uniqueAdded: allUrls.length,
      childCount: 0,
      sizeBytes: 0,
      contentType: 'application/json',
      error: null
    });
  }

  const sectionCounts = new Map();
  let maxDepth = 0;
  let withLastmod = 0;
  let withPriority = 0;
  let withChangefreq = 0;
  let totalImages = 0;
  for (const u of allUrls) {
    sectionCounts.set(u.section, (sectionCounts.get(u.section) || 0) + 1);
    if (u.depth > maxDepth) maxDepth = u.depth;
    if (u.lastmod) withLastmod++;
    if (u.priority) withPriority++;
    if (u.changefreq) withChangefreq++;
    totalImages += u.imagesCount || 0;
  }

  const sections = Array.from(sectionCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const validSitemaps = sitemapsDiscovered.filter((s) => s.type !== 'error');
  const errorSitemaps = sitemapsDiscovered.filter((s) => s.type === 'error');
  const hasXmlEntries = allUrls.some((u) => u.discoveryMethod === 'xml-sitemap' || u.discoveryMethod === 'feed');

  let status = 'not_found';
  if (allUrls.length > 0 && hasXmlEntries) status = 'found';
  else if (allUrls.length > 0) status = 'html_fallback';

  let notice = null;
  if (status === 'found' && totalMissingSitemaps > 0) {
    notice = `Extracted ${allUrls.length.toLocaleString()} unique URLs from ${sourceFileName}. Note: ${totalMissingSitemaps} referenced sitemap file(s) (see Sources tab) were not recorded in this .har — open them in your browser while recording or fetch them directly in Live URL mode so nothing is missed.`;
  } else if (status === 'found') {
    notice = `Extracted ${allUrls.length.toLocaleString()} unique URLs across ${subdomainsSet.size} host(s) from ${sourceFileName} (100% local in-memory, auth/cookie headers ignored).`;
  } else if (status === 'html_fallback') {
    notice = `No XML sitemap body was recorded in ${sourceFileName}. Extracted all ${allUrls.length.toLocaleString()} unique URLs (visited pages, SPA referers, redirects${includeCapturedHtmlLinks ? ', and HTML links' : ''}).${totalMissingSitemaps > 0 ? ` ${totalMissingSitemaps} sitemap(s) declared in robots.txt were not recorded.` : ' Tip: open /sitemap.xml while recording to capture the full XML sitemap.'}`;
  } else {
    notice = `No sitemap XML or page URLs were found inside ${sourceFileName}.`;
  }

  const shouldBuildTree = options.buildTree !== false;
  const treeResult = shouldBuildTree ? buildUrlTree(allUrls) : { tree: null, truncated: false, nodeCount: 0 };

  return {
    targetUrl,
    canonicalOrigin: canonicalOrigin || targetUrl,
    status,
    error: null,
    notice,
    durationMs: Date.now() - startTime,
    robotsTxt: {
      url: robotsTxtUrl,
      found: robotsTxtFound,
      sitemaps: robotsSitemaps,
      disallowCount: robotsStats.disallowCount,
      allowCount: robotsStats.allowCount
    },
    probedPaths: [`har://${sourceFileName}`],
    sitemaps: sitemapsDiscovered,
    sections,
    urls: allUrls,
    tree: treeResult.tree,
    stats: {
      totalUrls: allUrls.length,
      totalSitemaps: validSitemaps.length,
      totalSourcesChecked: entries.length,
      sectionsCount: sections.length,
      maxDepth,
      withLastmod,
      withPriority,
      withChangefreq,
      totalImages,
      duplicatesRemoved,
      truncated,
      treeTruncated: treeResult.truncated,
      errorsCount: errorSitemaps.length,
      usedHtmlFallback: status === 'html_fallback',
      fromHar: true,
      xmlUrlsCount,
      visitedPagesCount,
      htmlLinksCount,
      refererPagesCount,
      redirectUrlsCount,
      subdomainsCovered: Array.from(subdomainsSet).sort(),
      missingChildSitemapsCount: missingIndexChildren.length,
      uncapturedRobotsSitemapsCount: missingRobotsSitemaps.length
    }
  };
}

export default {
  fetchSitemap,
  extractSitemapFromHar,
  buildXmlSitemap
};
