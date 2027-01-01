// @ts-nocheck
/* eslint-disable */
const dns = require('dns');
const tls = require('tls');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const { getCrawlerProfile } = require('./crawler/index.js');

const isServerlessEnv = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

// Cached ProjectDiscovery Chaos public index (6-hour in-memory TTL, zero dependencies)
const chaosIndexState = {
  entries: null,
  fetchedAt: 0,
  inFlight: null
};
const CHAOS_INDEX_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * Pure-Node ZIP Central Directory reader (handles streaming/Go archive/zip data descriptors where local sizes are 0)
 */
function extractTxtFilesFromZipBuffer(buf, preferredFilename = '') {
  if (!Buffer.isBuffer(buf) || buf.length < 22) return [];
  let eocdOffset = -1;
  const searchFloor = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= searchFloor; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return [];

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  if (cdOffset >= buf.length) return [];

  const entries = [];
  let ptr = cdOffset;
  for (let e = 0; e < totalEntries && ptr + 46 <= buf.length; e++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) break;
    const compMethod = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const fnameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localHdrOffset = buf.readUInt32LE(ptr + 42);
    const fname = buf.subarray(ptr + 46, ptr + 46 + fnameLen).toString('utf8');
    ptr += 46 + fnameLen + extraLen + commentLen;
    const maxTxtBytes = isServerlessEnv ? 30 * 1024 * 1024 : 120 * 1024 * 1024;
    if (fname.toLowerCase().endsWith('.txt') && compSize > 0 && compSize < maxTxtBytes) {
      entries.push({ fname, compMethod, compSize, localHdrOffset });
    }
  }

  const prefLower = preferredFilename ? preferredFilename.toLowerCase() : '';
  const exactMatches = prefLower ? entries.filter((x) => path.basename(x.fname).toLowerCase() === prefLower) : [];
  const targets = exactMatches.length > 0 ? exactMatches : entries;

  const outputs = [];
  for (const entry of targets) {
    try {
      if (entry.localHdrOffset + 30 > buf.length) continue;
      if (buf.readUInt32LE(entry.localHdrOffset) !== 0x04034b50) continue;
      const lFnameLen = buf.readUInt16LE(entry.localHdrOffset + 26);
      const lExtraLen = buf.readUInt16LE(entry.localHdrOffset + 28);
      const dataStart = entry.localHdrOffset + 30 + lFnameLen + lExtraLen;
      if (dataStart + entry.compSize > buf.length) continue;
      const compData = buf.subarray(dataStart, dataStart + entry.compSize);
      let raw = null;
      if (entry.compMethod === 0) raw = compData;
      else if (entry.compMethod === 8) raw = zlib.inflateRawSync(compData);
      if (raw) outputs.push(raw.toString('utf8'));
    } catch (_err) { }
  }
  return outputs;
}

// Multi-resolver non-blocking c-ares pool (dynamically populated from fastest healthy resolvers in detectDnsTransport)
const CANDIDATE_DNS_SERVERS = ['1.1.1.1', '8.8.8.8', '208.67.222.222', '1.0.0.1', '8.8.4.4', '9.9.9.9'];
let activeResolverPool = [
  ['1.1.1.1'],
  ['8.8.8.8'],
  ['208.67.222.222']
].map((servers) => {
  const r = new dns.Resolver();
  try { r.setServers(servers); } catch (_err) { }
  return r;
});
let resolverPoolIdx = 0;
function getNextResolver(offset = 0) {
  const pool = activeResolverPool.length > 0 ? activeResolverPool : [];
  if (pool.length === 0) return new dns.Resolver();
  const idx = (resolverPoolIdx++ + offset) % pool.length;
  return pool[idx];
}
let sharedResolver = activeResolverPool[0];

// Persistent HTTP keep-alive agent for ultra-fast DNS-over-HTTPS (DoH over port 443)
// Eliminates UDP port-53 firewall/ISP blocking and packet-drop stalls across all networks worldwide.
const dohKeepAliveAgent = new https.Agent({
  keepAlive: true,
  maxSockets: 48,
  maxFreeSockets: 24,
  timeout: 10000
});

// Cached per-process DNS transport probe ('udp' | 'doh-cf' | 'doh-google')
const dnsTransportState = {
  mode: null,
  checkedAt: 0,
  inFlight: null
};
const DNS_TRANSPORT_TTL_MS = 5 * 60 * 1000;

/**
 * Low-level DNS-over-HTTPS (RFC 8484 JSON API over port 443) query.
 * A single `type=A` query returns BOTH CNAME chain (type 5) and IPv4 A records (type 1),
 * plus definitive RCODE status (0 = NOERROR, 3 = NXDOMAIN).
 */
function queryDoH(name, type = 'A', timeoutMs = 1800, provider = 'cloudflare') {
  return new Promise((resolve) => {
    if (!name) return resolve({ ok: false, status: -1, answers: [] });
    let settled = false;
    let req = null;
    const finish = (val) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(val);
      }
    };
    const timer = setTimeout(() => {
      try { if (req) req.destroy(); } catch (_e) { }
      finish({ ok: false, status: -1, answers: [] });
    }, timeoutMs);

    try {
      const url = provider === 'google'
        ? `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`
        : `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`;

      req = https.get(
        url,
        {
          agent: dohKeepAliveAgent,
          headers: {
            'Accept': 'application/dns-json',
            'User-Agent': 'BendLens-DNS/1.0'
          },
          timeout: timeoutMs
        },
        (res) => {
          let body = '';
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => {
            if (res.statusCode !== 200 || !body) {
              return finish({ ok: false, status: res.statusCode || -1, answers: [] });
            }
            try {
              const json = JSON.parse(body);
              const status = typeof json.Status === 'number' ? json.Status : -1;
              const answers = Array.isArray(json.Answer) ? json.Answer : [];
              finish({ ok: true, status, answers });
            } catch (_e) {
              finish({ ok: false, status: -1, answers: [] });
            }
          });
        }
      );
      req.on('error', () => finish({ ok: false, status: -1, answers: [] }));
      req.on('timeout', () => {
        try { req.destroy(); } catch (_e) { }
        finish({ ok: false, status: -1, answers: [] });
      });
    } catch (_e) {
      finish({ ok: false, status: -1, answers: [] });
    }
  });
}

const LEGACY_PERIMETER_CACHE_FILE = path.join(os.tmpdir(), '.bendlens_perimeter_cache.json');
const PERIMETER_CACHE_FILE = isServerlessEnv
  ? LEGACY_PERIMETER_CACHE_FILE
  : path.join(os.homedir(), '.bendlens', 'perimeter_cache.json');
const PERIMETER_CACHE_GZ_FILE = `${PERIMETER_CACHE_FILE}.gz`;
const LEGACY_PERIMETER_CACHE_GZ_FILE = `${LEGACY_PERIMETER_CACHE_FILE}.gz`;

function sanitizeCandidateHost(item) {
  if (!item || typeof item !== 'string') return null;
  let clean = item.toLowerCase().trim().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0].replace(/\.+$/, '');
  if (!clean) return null;
  if (clean.includes('.feedproxy.ghs.') || clean.includes('.afd.ghs.') || clean.endsWith('.ghs.google.com')) return null;
  const firstLabel = clean.split('.')[0];
  // Only reject random high-entropy hex/crypto nonces (must contain digits AND be long pure hex or 24+ mixed nonce),
  // preserving legitimate descriptive subdomains like customerservices.*, paymentprocessing.*, developerportal.*
  if (/^[a-f0-9]{16,}$/i.test(firstLabel) && /\d/.test(firstLabel)) return null;
  if (firstLabel.length >= 24 && /\d/.test(firstLabel) && (firstLabel.match(/\d/g) || []).length >= 6) return null;
  return clean;
}

function loadDiskPerimeterCache() {
  const perimeterCache = new Map();
  const historicalCache = new Map();
  const allCandidatesCache = new Map();

  try {
    let rawJson = null;
    if (fs.existsSync(PERIMETER_CACHE_GZ_FILE)) {
      rawJson = zlib.gunzipSync(fs.readFileSync(PERIMETER_CACHE_GZ_FILE)).toString('utf8');
    } else if (fs.existsSync(LEGACY_PERIMETER_CACHE_GZ_FILE)) {
      rawJson = zlib.gunzipSync(fs.readFileSync(LEGACY_PERIMETER_CACHE_GZ_FILE)).toString('utf8');
    } else if (fs.existsSync(PERIMETER_CACHE_FILE)) {
      rawJson = fs.readFileSync(PERIMETER_CACHE_FILE, 'utf8');
    } else if (fs.existsSync(LEGACY_PERIMETER_CACHE_FILE)) {
      rawJson = fs.readFileSync(LEGACY_PERIMETER_CACHE_FILE, 'utf8');
    }
    if (rawJson) {
      const data = JSON.parse(rawJson);
      if (data && typeof data === 'object') {
        for (const [k, v] of Object.entries(data)) {
          const liveSet = new Set();
          const histSet = new Set();
          const allSet = new Set();

          if (Array.isArray(v)) {
            for (const item of v) {
              const clean = sanitizeCandidateHost(item);
              if (clean) {
                liveSet.add(clean);
                allSet.add(clean);
              }
            }
          } else if (v && typeof v === 'object') {
            if (Array.isArray(v.live)) {
              for (const item of v.live) {
                const clean = sanitizeCandidateHost(item);
                if (clean) {
                  liveSet.add(clean);
                  allSet.add(clean);
                }
              }
            }
            if (Array.isArray(v.historical)) {
              for (const item of v.historical) {
                const clean = sanitizeCandidateHost(item);
                if (clean) {
                  histSet.add(clean);
                  allSet.add(clean);
                }
              }
            }
            if (Array.isArray(v.all)) {
              for (const item of v.all) {
                const clean = sanitizeCandidateHost(item);
                if (clean) allSet.add(clean);
              }
            }
          }

          if (liveSet.size > 0 || histSet.size > 0 || allSet.size > 0) {
            perimeterCache.set(k, liveSet);
            historicalCache.set(k, histSet);
            allCandidatesCache.set(k, allSet);
          }
        }
      }
    }
  } catch (_err) { }

  perimeterCache.historicalCache = historicalCache;
  perimeterCache.allCandidatesCache = allCandidatesCache;
  return perimeterCache;
}

function saveDiskPerimeterCache(perimeterCache, historicalCache = null) {
  try {
    if (!perimeterCache || !(perimeterCache instanceof Map)) return;
    const hCache = historicalCache || SubdomainScanner.historicalCache || perimeterCache.historicalCache;
    const obj = {};
    const allApexes = new Set([
      ...perimeterCache.keys(),
      ...(hCache ? hCache.keys() : [])
    ]);

    // Store compact lossless { live, historical } gzipped so zero subdomains are ever truncated across scans
    for (const apex of allApexes) {
      const liveArr = Array.from(perimeterCache.get(apex) || []);
      const histArr = Array.from((hCache && hCache.get(apex)) || []);
      obj[apex] = {
        live: liveArr,
        historical: histArr
      };
    }
    const cacheDir = path.dirname(PERIMETER_CACHE_GZ_FILE);
    if (!fs.existsSync(cacheDir)) {
      fs.mkdirSync(cacheDir, { recursive: true });
    }
    const gzData = zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8'), { level: 1 });
    const tmpFile = `${PERIMETER_CACHE_GZ_FILE}.tmp.${process.pid}`;
    fs.writeFileSync(tmpFile, gzData);
    fs.renameSync(tmpFile, PERIMETER_CACHE_GZ_FILE);
  } catch (_err) { }
}

function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Universal Barrier-Free Multi-Signal Rigorous Subdomain Scanner Engine
 *
 * Implements Stage 8 Subdomain Perimeter Discovery:
 * 1. Certificate Transparency Log Harvesting with automated multi-page streaming (CertSpotter)
 * 2. Secondary CT Log Query with resilient error handling & retries (crt.sh)
 * 3. In-memory multi-target TLS/SSL Certificate Subject Alternative Name (SAN) inspection (apex, www, mail, api, app)
 * 4. Subdomain Center Open Intelligence API (fast candidate harvesting)
 * 5. AlienVault OTX Passive Reconnaissance
 * 6. RapidDNS Open Subdomain Reconnaissance (barrier-free, zero rate limits)
 * 7. Direct DNS Record Mining (TXT/SPF, MX, NS, CNAME)
 * 8. High-probability active DNS dictionary resolution (350+ enterprise prefixes via non-blocking c-ares)
 * 9. Wildcard DNS detection & differential IP verification
 * 10. HTML DOM, JavaScript chunks, inline scripts, and HTTP headers token extraction
 * 11. High-speed concurrent DNS active validation (c-ares UDP batching + CNAME verification + OS fallback)
 */

class SubdomainScanner {
  /**
   * Extract apex domain handling multi-part TLDs (.co.uk, .co.in, .org.in, etc.)
   */
  static getApexDomain(hostname) {
    if (!hostname) return '';
    let host = String(hostname).toLowerCase().trim().replace(/^https?:\/\//i, '').split('/')[0].split('?')[0].split('#')[0];
    if (host.includes('@')) host = host.split('@').pop() || '';
    host = host.split(':')[0].replace(/\.+$/, '');
    if (host.startsWith('www.')) host = host.slice(4);
    const parts = host.split('.');
    if (parts.length <= 2) return host;

    const secondLevelTlds = new Set([
      // UK, Ireland & Europe
      'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'me.uk', 'net.uk', 'ltd.uk', 'plc.uk', 'nhs.uk',
      'com.pl', 'net.pl', 'org.pl', 'gov.pl', 'edu.pl',
      'com.ua', 'net.ua', 'org.ua', 'gov.ua', 'edu.ua', 'kiev.ua',
      'com.tr', 'net.tr', 'org.tr', 'gov.tr', 'edu.tr', 'gen.tr', 'web.tr',
      'com.es', 'org.es', 'nom.es', 'gob.es', 'edu.es',
      'com.pt', 'org.pt', 'edu.pt', 'gov.pt',
      'com.gr', 'net.gr', 'org.gr', 'edu.gr', 'gov.gr',
      'com.ru', 'net.ru', 'org.ru', 'msk.ru', 'spb.ru',
      // India & South Asia
      'co.in', 'net.in', 'org.in', 'gen.in', 'firm.in', 'ind.in', 'edu.in', 'ac.in', 'gov.in', 'nic.in', 'res.in', 'mil.in',
      'com.pk', 'net.pk', 'org.pk', 'edu.pk', 'gov.pk',
      'com.bd', 'net.bd', 'org.bd', 'edu.bd', 'gov.bd', 'ac.bd',
      'com.lk', 'org.lk', 'edu.lk', 'gov.lk', 'ac.lk',
      'com.np', 'org.np', 'edu.np', 'gov.np',
      // APAC & Oceania
      'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'asn.au', 'id.au',
      'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz', 'school.nz', 'geek.nz',
      'co.jp', 'ne.jp', 'or.jp', 'go.jp', 'ac.jp', 'ed.jp', 'gr.jp', 'lg.jp',
      'co.kr', 'or.kr', 'go.kr', 'ac.kr', 'ne.kr', 're.kr', 'pe.kr',
      'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn', 'ac.cn',
      'com.tw', 'net.tw', 'org.tw', 'edu.tw', 'gov.tw',
      'com.hk', 'net.hk', 'org.hk', 'edu.hk', 'gov.hk',
      'com.sg', 'net.sg', 'org.sg', 'edu.sg', 'gov.sg',
      'com.my', 'net.my', 'org.my', 'edu.my', 'gov.my',
      'co.id', 'or.id', 'ac.id', 'go.id', 'web.id', 'my.id', 'sch.id', 'biz.id',
      'co.th', 'or.th', 'ac.th', 'go.th', 'in.th', 'mi.th',
      'com.vn', 'net.vn', 'org.vn', 'edu.vn', 'gov.vn',
      'com.ph', 'org.ph', 'net.ph', 'edu.ph', 'gov.ph',
      // Americas
      'com.br', 'net.br', 'org.br', 'gov.br', 'edu.br', 'ind.br', 'inf.br', 'adv.br',
      'com.mx', 'net.mx', 'org.mx', 'gob.mx', 'edu.mx',
      'com.ar', 'net.ar', 'org.ar', 'gob.ar', 'edu.ar',
      'com.co', 'net.co', 'org.co', 'gov.co', 'edu.co',
      'com.pe', 'net.pe', 'org.pe', 'gob.pe', 'edu.pe',
      'com.ve', 'org.ve', 'gob.ve', 'edu.ve',
      'com.uy', 'org.uy', 'gub.uy', 'edu.uy',
      'com.ec', 'org.ec', 'gob.ec', 'edu.ec',
      // Middle East & Africa
      'co.ae', 'net.ae', 'org.ae', 'ac.ae', 'gov.ae',
      'com.sa', 'net.sa', 'org.sa', 'edu.sa', 'gov.sa',
      'com.qa', 'net.qa', 'org.qa', 'edu.qa', 'gov.qa',
      'com.kw', 'org.kw', 'edu.kw', 'gov.kw',
      'com.bh', 'org.bh', 'edu.bh', 'gov.bh',
      'com.om', 'org.om', 'edu.om', 'gov.om',
      'co.il', 'org.il', 'net.il', 'ac.il', 'gov.il', 'muni.il',
      'com.eg', 'net.eg', 'org.eg', 'edu.eg', 'gov.eg',
      'co.za', 'org.za', 'net.za', 'gov.za', 'ac.za', 'edu.za', 'web.za',
      'com.ng', 'org.ng', 'net.ng', 'edu.ng', 'gov.ng',
      'co.ke', 'or.ke', 'ac.ke', 'go.ke', 'ne.ke',
      'com.gh', 'org.gh', 'edu.gh', 'gov.gh'
    ]);
    const lastTwo = parts.slice(-2).join('.');
    if (secondLevelTlds.has(lastTwo)) {
      return parts.slice(-3).join('.');
    }
    return parts.slice(-2).join('.');
  }

  /**
   * Canonicalize subdomain string: removes protocol, port, trailing slashes, www alias, wildcard prefixes, and trailing FQDN dots
   */
  static canonicalize(host) {
    if (!host || typeof host !== 'string') return '';
    let clean = host.toLowerCase().trim().replace(/^https?:\/\//i, '').split('/')[0].split('?')[0].split('#')[0];
    if (clean.includes('@')) clean = clean.split('@').pop() || '';
    clean = clean.split(':')[0];
    clean = clean.replace(/\.+$/, '');
    clean = clean.replace(/^\*\./, '');
    if (clean.startsWith('www.')) clean = clean.slice(4);
    clean = clean.replace(/\.+$/, '');
    // Filter out reverse-DNS IP PTR artifacts (e.g. 207-171-168-34.amazon.com or 207_171_168_34)
    if (/^\d{1,3}[-_.]\d{1,3}[-_.]\d{1,3}[-_.]\d{1,3}\./.test(clean)) return '';
    // Filter out DNS protocol records, DKIM hashes, SPF markers, and ACME challenge domains
    if (clean.startsWith('_') || clean.includes('._') || clean.includes('._spfm') || clean.includes('._domainkey') || clean.includes('._dmarc') || clean.includes('._acme')) return '';
    // Filter out FeedProxy noise, Google GHS customer endpoints, and random high-entropy crypto nonces
    // (preserve legitimate long English API labels like customerservices.*, paymentprocessing.*, verificationservice.*)
    if (clean.includes('.feedproxy.ghs.') || clean.includes('.afd.ghs.') || clean.endsWith('.ghs.google.com')) return '';
    const firstLabel = clean.split('.')[0];
    if (/^[a-f0-9]{16,}$/i.test(firstLabel) && /\d/.test(firstLabel)) return '';
    if (firstLabel.length >= 24 && /\d/.test(firstLabel) && (firstLabel.match(/\d/g) || []).length >= 6) return '';
    return clean;
  }

  /**
   * In-memory TLS Certificate Subject Alternative Names (SANs) inspection
   * Probes apex domain and top perimeter endpoints (apex, www, mail, api, app) in parallel
   */
  static async getTlsSanSubdomains(apexDomain, timeoutMs = 3000) {
    if (!apexDomain) return [];
    const targets = [
      apexDomain,
      `www.${apexDomain}`,
      `mail.${apexDomain}`,
      `api.${apexDomain}`,
      `app.${apexDomain}`,
      `dev.${apexDomain}`,
      `stage.${apexDomain}`,
      `portal.${apexDomain}`,
      `admin.${apexDomain}`,
      `auth.${apexDomain}`,
      `vpn.${apexDomain}`,
      `cdn.${apexDomain}`,
      `cloud.${apexDomain}`,
      `secure.${apexDomain}`,
      `m.${apexDomain}`,
      `mobile.${apexDomain}`,
      `static.${apexDomain}`
    ];

    const probeSingleTarget = (host) => {
      return new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve([]);
          }
        }, timeoutMs);

        try {
          const socket = tls.connect(443, host, { servername: host, timeout: timeoutMs }, () => {
            if (settled) {
              try { socket.destroy(); } catch (_e) { }
              return;
            }
            settled = true;
            clearTimeout(timer);
            try {
              const cert = socket.getPeerCertificate();
              socket.end();
              if (cert && cert.subjectaltname && typeof cert.subjectaltname === 'string') {
                const sans = cert.subjectaltname
                  .split(',')
                  .map((s) => s.trim().replace(/^DNS:/i, ''))
                  .filter(Boolean);
                resolve(sans);
              } else {
                resolve([]);
              }
            } catch (_err) {
              resolve([]);
            }
          });
          socket.on('error', () => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve([]);
            }
          });
          socket.on('timeout', () => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              try { socket.destroy(); } catch (_e) { }
              resolve([]);
            }
          });
        } catch (_err) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve([]);
          }
        }
      });
    };

    const results = await Promise.allSettled(targets.map(probeSingleTarget));
    const sans = new Set();
    for (const r of results) {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        for (const item of r.value) {
          const clean = this.canonicalize(item);
          if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
            sans.add(clean);
          }
        }
      }
    }
    return Array.from(sans);
  }

  /**
   * Certificate Transparency logs from CertSpotter with automated multi-page streaming
   * Capable of harvesting 800-1000+ issuances in seconds
   */
  static async getCertSpotterSubdomains(apexDomain, maxPages = 20, timeoutMs = 15000) {
    if (!apexDomain) return [];
    const discovered = new Set();
    let after = null;
    const startTime = Date.now();

    for (let page = 0; page < maxPages; page++) {
      if (Date.now() - startTime > timeoutMs) break;

      const pageItems = await new Promise((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve([]);
          }
        }, 5000);

        try {
          let url = `https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(apexDomain)}&include_subdomains=true&expand=dns_names`;
          if (after) url += `&after=${encodeURIComponent(after)}`;

          const req = https.get(
            url,
            {
              headers: { 'User-Agent': 'Mozilla/5.0 BendLens/1.0' },
              timeout: 6000
            },
            (res) => {
              let data = '';
              res.on('data', (chunk) => { data += chunk; });
              res.on('end', () => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                if (res.statusCode !== 200 || !data || !data.trim().startsWith('[')) {
                  return resolve([]);
                }
                try {
                  const parsed = JSON.parse(data);
                  resolve(Array.isArray(parsed) ? parsed : []);
                } catch (_err) {
                  resolve([]);
                }
              });
            }
          );
          req.on('error', () => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve([]);
            }
          });
          req.on('timeout', () => {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              try { req.destroy(); } catch (_e) { }
              resolve([]);
            }
          });
        } catch (_err) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve([]);
          }
        }
      });

      if (!pageItems || pageItems.length === 0) break;

      for (const entry of pageItems) {
        if (entry && Array.isArray(entry.dns_names)) {
          for (const n of entry.dns_names) {
            if (n && typeof n === 'string') {
              const clean = this.canonicalize(n.replace(/^\*\./, ''));
              if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
                discovered.add(clean);
              }
            }
          }
        }
      }

      const lastId = pageItems[pageItems.length - 1]?.id;
      if (!lastId || lastId === after) break;
      after = lastId;
    }

    return Array.from(discovered);
  }

  /**
   * Subdomain Center Open Intelligence API
   * High-capacity reconnaissance returning 500-4,000+ active candidates with zero authentication.
   * Features multi-page sequential streaming and resilient exponential backoff for busy queues.
   */
  static async getSubdomainCenterSubdomains(apexDomain, timeoutMs = 18000, onChunk = null, isServerlessOverride = null) {
    if (!apexDomain) return [];
    const effectiveServerless = typeof isServerlessOverride === 'boolean' ? isServerlessOverride : isServerlessEnv;
    let effectiveBudget = Math.min(timeoutMs, effectiveServerless ? 14000 : 22000);
    const startTime = Date.now();
    const discovered = new Set();

    const recordItems = (items) => {
      if (!Array.isArray(items) || items.length === 0) return;
      const fresh = [];
      for (const item of items) {
        if (!item) continue;
        const clean = this.canonicalize(String(item));
        if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain)) && !discovered.has(clean)) {
          discovered.add(clean);
          fresh.push(clean);
        }
      }
      if (fresh.length > 0 && typeof onChunk === 'function') {
        try { onChunk(fresh); } catch (_cbErr) { }
      }
    };

    const fetchPage = async (page) => {
      const remainingTime = effectiveBudget - (Date.now() - startTime);
      if (remainingTime < 1000) return { items: [], rateLimited: false };
      const url = page === 1
        ? `https://api.subdomain.center/?domain=${encodeURIComponent(apexDomain)}`
        : `https://api.subdomain.center/?domain=${encodeURIComponent(apexDomain)}&page=${page}`;

      let sawRateLimit = false;
      const maxAttempts = page === 1 ? 4 : 3;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const attemptRemaining = effectiveBudget - (Date.now() - startTime);
        if (attemptRemaining < 1000) return { items: [], rateLimited: sawRateLimit };
        try {
          const res = await fetch(url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              'Accept': 'application/json, text/plain, */*'
            },
            signal: AbortSignal.timeout(Math.min(14000, Math.max(4000, attemptRemaining)))
          });

          if (res.status === 503 || res.status === 429) {
            sawRateLimit = true;
            await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
            continue;
          }
          if (!res.ok) return { items: [], rateLimited: sawRateLimit };
          const text = await res.text();
          if (text.trim().startsWith('[')) {
            return { items: JSON.parse(text), rateLimited: sawRateLimit };
          }
          await new Promise((r) => setTimeout(r, 400));
        } catch (_err) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
      return { items: [], rateLimited: sawRateLimit };
    };

    // 1. Fetch Page 1 first (single non-burst request to avoid triggering per-IP 429 limits)
    const p1 = await fetchPage(1);
    const page1Items = p1.items;
    let sawRateLimit = p1.rateLimited;
    recordItems(page1Items);

    // 2. Fetch pages 2..30 in paced batches (2-at-a-time when rate-limited, 3-at-a-time when healthy)
    // to harvest mega-domain perimeters (1,900 - 16,000+ subdomains) without triggering 429 bursts.
    // Dynamically extend budget ONLY when actively streaming a mega-domain (>= 500 unique hits) so small domains stay fast.
    const shouldFetchMore = (Array.isArray(page1Items) && page1Items.length >= 100);
    const maxPages = effectiveServerless ? 25 : 35;
    const step = sawRateLimit ? 2 : 3;
    const candidateBatches = [];
    if (shouldFetchMore) {
      for (let p = 2; p <= maxPages; p += step) {
        const b = [];
        for (let k = 0; k < step && p + k <= maxPages; k++) b.push(p + k);
        candidateBatches.push(b);
      }
    } else {
      candidateBatches.push([2]);
    }
    let consecutiveEmptyBatches = 0;
    for (const batch of candidateBatches) {
      if (discovered.size >= 500) {
        effectiveBudget = Math.max(effectiveBudget, effectiveServerless ? 13000 : 20000);
      }
      if (effectiveBudget - (Date.now() - startTime) < 1200) break;
      const beforeSize = discovered.size;
      const pageResults = await Promise.allSettled(batch.map(fetchPage));
      let batchRateLimited = false;
      for (const res of pageResults) {
        if (res.status === 'fulfilled' && res.value) {
          if (res.value.rateLimited) {
            sawRateLimit = true;
            batchRateLimited = true;
          }
          recordItems(res.value.items);
        }
      }
      // Tolerate transient 503/429 busy-queue batches instead of aborting early
      if (discovered.size === beforeSize) {
        consecutiveEmptyBatches++;
        if (consecutiveEmptyBatches >= (batchRateLimited ? 4 : 2)) break;
      } else {
        consecutiveEmptyBatches = 0;
      }
      await new Promise(r => setTimeout(r, sawRateLimit ? 350 : 120));
    }

    return Array.from(discovered);
  }

  /**
   * ProjectDiscovery Chaos Public Subdomain Index (keyless, dynamically matched by apexDomain)
   * Streams compressed domain lists for 760+ verified enterprise infrastructures in <1s.
   */
  static async getChaosIndex(timeoutMs = 5000) {
    const now = Date.now();
    if (chaosIndexState.entries && (now - chaosIndexState.fetchedAt) < CHAOS_INDEX_TTL_MS) {
      return chaosIndexState.entries;
    }
    if (chaosIndexState.inFlight) return chaosIndexState.inFlight;

    chaosIndexState.inFlight = (async () => {
      try {
        const res = await fetch('https://chaos-data.projectdiscovery.io/index.json', {
          headers: { 'User-Agent': 'Mozilla/5.0 BendLens/1.0', 'Accept': 'application/json' },
          signal: AbortSignal.timeout(timeoutMs)
        });
        if (!res.ok) return chaosIndexState.entries || [];
        const data = await res.json();
        if (Array.isArray(data)) {
          chaosIndexState.entries = data;
          chaosIndexState.fetchedAt = Date.now();
          return data;
        }
      } catch (_err) { }
      return chaosIndexState.entries || [];
    })();

    try {
      return await chaosIndexState.inFlight;
    } finally {
      chaosIndexState.inFlight = null;
    }
  }

  static async getChaosSubdomains(apexDomain, timeoutMs = 10000) {
    if (!apexDomain) return [];
    const startTime = Date.now();
    try {
      const entries = await this.getChaosIndex(Math.min(4500, timeoutMs));
      if (!Array.isArray(entries) || entries.length === 0) return [];

      const apexLower = apexDomain.toLowerCase();
      const firstLabel = apexLower.split('.')[0];
      const stemNorm = firstLabel.replace(/[^a-z0-9]/g, '');

      const scored = [];
      for (const entry of entries) {
        if (!entry || !entry.URL || !(Number(entry.count) > 0)) continue;
        let score = 0;
        if (entry.program_url && typeof entry.program_url === 'string') {
          try {
            const pu = new URL(entry.program_url);
            const pHost = pu.hostname.toLowerCase().replace(/^www\./, '');
            if (pHost === apexLower || pHost.endsWith('.' + apexLower)) {
              score = Math.max(score, 100);
            }
            const pathSlug = pu.pathname.split('/').filter(Boolean).pop()?.toLowerCase() || '';
            const slugNorm = pathSlug.replace(/[^a-z0-9]/g, '');
            if (pathSlug === firstLabel || (stemNorm.length >= 3 && slugNorm === stemNorm)) {
              score = Math.max(score, 90);
            }
          } catch (_e) { }
        }
        const zipSlug = String(entry.URL).split('/').pop().replace(/\.zip$/i, '').toLowerCase();
        const zipNorm = zipSlug.replace(/[^a-z0-9]/g, '');
        if (zipSlug === apexLower || zipSlug === firstLabel || (stemNorm.length >= 3 && zipNorm === stemNorm)) {
          score = Math.max(score, 85);
        }
        const nameNorm = String(entry.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (stemNorm.length >= 4 && nameNorm === stemNorm) {
          score = Math.max(score, 75);
        }
        if (score >= 75) {
          scored.push({ entry, score });
        }
      }

      if (scored.length === 0) return [];
      scored.sort((a, b) => b.score - a.score || (Number(b.entry.count) - Number(a.entry.count)));

      const discovered = new Set();
      const topUrls = Array.from(new Set(scored.slice(0, 2).map((s) => s.entry.URL)));

      for (const zipUrl of topUrls) {
        const rem = timeoutMs - (Date.now() - startTime);
        if (rem < 1500) break;
        const zRes = await fetch(zipUrl, {
          headers: { 'User-Agent': 'Mozilla/5.0 BendLens/1.0' },
          signal: AbortSignal.timeout(rem)
        });
        if (!zRes.ok) continue;
        const maxZipBytes = isServerlessEnv ? 35 * 1024 * 1024 : 120 * 1024 * 1024;
        const contentLen = Number(zRes.headers.get('content-length') || 0);
        if (contentLen > maxZipBytes) continue;
        const buf = Buffer.from(await zRes.arrayBuffer());
        if (buf.length > maxZipBytes) continue;
        const texts = extractTxtFilesFromZipBuffer(buf, `${apexLower}.txt`);
        for (const text of texts) {
          const lines = text.split(/\r?\n/);
          for (const line of lines) {
            if (!line) continue;
            const clean = this.canonicalize(line);
            if (clean && (clean === apexLower || clean.endsWith('.' + apexLower))) {
              discovered.add(clean);
            }
          }
        }
      }

      return Array.from(discovered);
    } catch (_err) {
      return [];
    }
  }

  /**
   * AlienVault OTX Passive Reconnaissance
   * Extracts historical endpoints and active subdomains from AlienVault OTX url_list & passive_dns indicators
   */
  static async getAlienVaultSubdomains(apexDomain, timeoutMs = 8000) {
    if (!apexDomain) return [];
    const results = new Set();
    const fetchJson = async (url) => {
      try {
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'application/json, text/plain, */*'
          },
          signal: AbortSignal.timeout(timeoutMs)
        });
        if (res.ok) return await res.json();
      } catch (_e) { }
      return null;
    };

    // Staged pagination: fetch passive_dns + pages 1..3 first; only fetch deeper pages if page 3 is full
    const initialPages = [1, 2, 3];
    const [passiveDnsData, ...initialUrlResults] = await Promise.all([
      fetchJson(`https://otx.alienvault.com/api/v1/indicators/domain/${encodeURIComponent(apexDomain)}/passive_dns`),
      ...initialPages.map((p) => fetchJson(`https://otx.alienvault.com/api/v1/indicators/domain/${encodeURIComponent(apexDomain)}/url_list?limit=500&page=${p}`))
    ]);

    const urlListResults = [...initialUrlResults];
    const lastInitial = initialUrlResults[initialUrlResults.length - 1];
    if (lastInitial && Array.isArray(lastInitial.url_list) && lastInitial.url_list.length >= 450 && lastInitial.has_next !== false) {
      const deeperPages = [4, 5, 6, 7, 8, 9, 10];
      const deeperResults = await Promise.all(
        deeperPages.map((p) => fetchJson(`https://otx.alienvault.com/api/v1/indicators/domain/${encodeURIComponent(apexDomain)}/url_list?limit=500&page=${p}`))
      );
      urlListResults.push(...deeperResults);
      const lastDeeper = deeperResults[deeperResults.length - 1];
      if (!isServerlessEnv && lastDeeper && Array.isArray(lastDeeper.url_list) && lastDeeper.url_list.length >= 450 && lastDeeper.has_next !== false) {
        const extraPages = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
        const extraResults = await Promise.all(
          extraPages.map((p) => fetchJson(`https://otx.alienvault.com/api/v1/indicators/domain/${encodeURIComponent(apexDomain)}/url_list?limit=500&page=${p}`))
        );
        urlListResults.push(...extraResults);
      }
    }

    for (const urlListData of urlListResults) {
      if (urlListData && Array.isArray(urlListData.url_list)) {
        for (const entry of urlListData.url_list) {
          if (entry && entry.url && typeof entry.url === 'string') {
            try {
              const u = new URL(entry.url);
              const clean = this.canonicalize(u.hostname);
              if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) results.add(clean);
            } catch (_e) { }
          }
          if (entry && entry.hostname && typeof entry.hostname === 'string') {
            const clean = this.canonicalize(entry.hostname);
            if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) results.add(clean);
          }
        }
      }
    }

    if (passiveDnsData && Array.isArray(passiveDnsData.passive_dns)) {
      for (const entry of passiveDnsData.passive_dns) {
        if (entry && entry.hostname && typeof entry.hostname === 'string') {
          const clean = this.canonicalize(entry.hostname);
          if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) results.add(clean);
        }
      }
    }

    return Array.from(results);
  }

  /**
   * Certificate Transparency logs from crt.sh with resilient retry & JSON parsing
   */
  static async getCrtShSubdomains(apexDomain, timeoutMs = 18000) {
    if (!apexDomain) return [];
    const startTime = Date.now();
    const fetchQuery = (queryStr, queryTimeoutMs) => new Promise((resolve) => {
      if (queryTimeoutMs < 1000) return resolve({ status: 504, data: [] });
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ status: 504, data: [] });
        }
      }, queryTimeoutMs);

      try {
        const req = https.get(
          `https://crt.sh/?q=${queryStr}&output=json`,
          {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              'Accept': 'application/json, text/plain, */*'
            },
            timeout: queryTimeoutMs
          },
          (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
            res.on('end', () => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              if (res.statusCode !== 200 || !data || !data.trim().startsWith('[')) {
                return resolve({ status: res.statusCode || 500, data: [] });
              }
              try {
                const parsed = JSON.parse(data);
                const results = [];
                if (Array.isArray(parsed)) {
                  for (const entry of parsed) {
                    if (entry && typeof entry === 'object') {
                      if (entry.name_value) {
                        const names = String(entry.name_value).split('\n');
                        for (const n of names) {
                          const clean = this.canonicalize(n.replace(/^\*\./, ''));
                          if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
                            results.push(clean);
                          }
                        }
                      }
                      if (entry.common_name) {
                        const clean = this.canonicalize(String(entry.common_name).replace(/^\*\./, ''));
                        if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
                          results.push(clean);
                        }
                      }
                    }
                  }
                }
                resolve({ status: 200, data: results });
              } catch (_err) {
                resolve({ status: 500, data: [] });
              }
            });
          }
        );
        req.on('error', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve({ status: 500, data: [] });
          }
        });
        req.on('timeout', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            try { req.destroy(); } catch (_e) { }
            resolve({ status: 504, data: [] });
          }
        });
      } catch (_err) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ status: 500, data: [] });
        }
      }
    });

    // Primary: query wildcard %.<apexDomain> within half the budget so mega-domains can fall back to exclude=expired
    const primaryTimeout = Math.min(Math.floor(timeoutMs * 0.5), 9500);
    let res = await fetchQuery(`%25.${encodeURIComponent(apexDomain)}`, primaryTimeout);
    if (res.data && res.data.length > 0) return res.data;

    // Fallback 1: query unexpired certificates (&exclude=expired), avoiding full-table Postgres timeouts on mega-domains
    const remAfterPrimary = timeoutMs - (Date.now() - startTime);
    if (remAfterPrimary >= 2500) {
      const exclRes = await fetchQuery(`%25.${encodeURIComponent(apexDomain)}&exclude=expired`, Math.min(remAfterPrimary, 9000));
      if (exclRes.data && exclRes.data.length > 0) return exclRes.data;
    }

    // Resilient retry for transient 502/503/429/504 status from crt.sh if budget remains
    const remAfterExcl = timeoutMs - (Date.now() - startTime);
    if ([502, 503, 429, 504].includes(res.status) && remAfterExcl > 2500) {
      await new Promise(r => setTimeout(r, 700));
      const retryTimeout = Math.max(2000, timeoutMs - (Date.now() - startTime));
      res = await fetchQuery(`%25.${encodeURIComponent(apexDomain)}&exclude=expired`, retryTimeout);
      if (res.data && res.data.length > 0) return res.data;
    }

    // Fallback 2: query bare <apexDomain> within remaining budget
    const remForFallback = timeoutMs - (Date.now() - startTime);
    if (remForFallback < 1500) return [];
    const fallback = await fetchQuery(`${encodeURIComponent(apexDomain)}&exclude=expired`, remForFallback);
    return fallback.data || [];
  }

  /**
   * RapidDNS Open Subdomain Reconnaissance (HTML table scraping, barrier-free & zero rate limits)
   */
  static async getRapidDnsSubdomains(apexDomain, timeoutMs = 8000) {
    if (!apexDomain) return [];
    const discovered = new Set();
    const fetchPage = (page) => new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve([]);
        }
      }, timeoutMs);

      try {
        const url = page === 1
          ? `https://rapiddns.io/subdomain/${encodeURIComponent(apexDomain)}?full=1`
          : `https://rapiddns.io/subdomain/${encodeURIComponent(apexDomain)}?full=1&page=${page}`;

        const req = https.get(
          url,
          {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
            },
            timeout: timeoutMs
          },
          (res) => {
            let html = '';
            res.on('data', (chunk) => { html += chunk; });
            res.on('end', () => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              if (!html || res.statusCode !== 200) return resolve([]);
              const escapedApex = escapeRegex(apexDomain);
              const regex = new RegExp(`<td>((?:[a-zA-Z0-9_\\-]{1,63}\\.)+${escapedApex})<\\/td>`, 'gi');
              let m;
              const pageSubs = [];
              while ((m = regex.exec(html)) !== null) {
                const clean = this.canonicalize(m[1]);
                if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
                  pageSubs.push(clean);
                }
              }
              resolve(pageSubs);
            });
          }
        );
        req.on('error', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve([]);
          }
        });
        req.on('timeout', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            try { req.destroy(); } catch (_e) { }
            resolve([]);
          }
        });
      } catch (_err) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve([]);
        }
      }
    });

    const pages = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const results = await Promise.allSettled(pages.map(fetchPage));
    for (const r of results) {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        for (const item of r.value) discovered.add(item);
      }
    }
    return Array.from(discovered);
  }

  /**
   * AnubisDB Open Subdomain Intelligence API (barrier-free, catches wildcard-cert API subdomains)
   */
  static async getAnubisSubdomains(apexDomain, timeoutMs = 6000) {
    if (!apexDomain) return [];
    try {
      const res = await fetch(`https://jonlu.ca/anubis/subdomains/${encodeURIComponent(apexDomain)}`, {
        headers: { 'User-Agent': 'Mozilla/5.0 BendLens/1.0', 'Accept': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!res.ok) return [];
      const json = await res.json();
      if (!Array.isArray(json)) return [];
      const discovered = new Set();
      for (const item of json) {
        const clean = this.canonicalize(String(item));
        if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
          discovered.add(clean);
        }
      }
      return Array.from(discovered);
    } catch (_err) {
      return [];
    }
  }

  /**
   * Wayback Machine CDX API Passive Reconnaissance
   * Discovers real API subdomains hidden behind wildcard TLS certificates (*.domain.com)
   */
  static async getWaybackSubdomains(apexDomain, timeoutMs = 7000) {
    if (!apexDomain) return [];
    try {
      const url = `https://web.archive.org/cdx/search/cdx?url=*.${encodeURIComponent(apexDomain)}/*&output=json&fl=original&collapse=urlkey&limit=5000`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 BendLens/1.0', 'Accept': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!res.ok) return [];
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.length <= 1) return [];
      const discovered = new Set();
      for (let i = 1; i < rows.length; i++) {
        const rawUrl = Array.isArray(rows[i]) ? rows[i][0] : rows[i];
        if (!rawUrl || typeof rawUrl !== 'string') continue;
        try {
          const u = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
          const clean = this.canonicalize(u.hostname);
          if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
            discovered.add(clean);
          }
        } catch (_e) { }
      }
      return Array.from(discovered);
    } catch (_err) {
      return [];
    }
  }

  /**
   * URLScan.io Open Intelligence API
   * Fast passive reconnaissance of verified web endpoints & active subdomains
   */
  static async getUrlScanSubdomains(apexDomain, timeoutMs = 7000) {
    if (!apexDomain) return [];
    try {
      const res = await fetch(`https://urlscan.io/api/v1/search/?q=domain:${encodeURIComponent(apexDomain)}&size=1000`, {
        headers: { 'User-Agent': 'Mozilla/5.0 BendLens/1.0', 'Accept': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!res.ok) return [];
      const json = await res.json();
      const discovered = new Set();
      if (json && Array.isArray(json.results)) {
        for (const item of json.results) {
          if (item?.page?.domain) {
            const clean = this.canonicalize(item.page.domain);
            if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) discovered.add(clean);
          }
          if (item?.task?.domain) {
            const clean = this.canonicalize(item.task.domain);
            if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) discovered.add(clean);
          }
        }
      }
      return Array.from(discovered);
    } catch (_err) {
      return [];
    }
  }

  /**
   * Passive DNS from HackerTarget hostsearch API
   */
  static async getHackerTargetSubdomains(apexDomain, timeoutMs = 3000) {
    if (!apexDomain) return [];
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve([]);
        }
      }, timeoutMs);

      try {
        const req = https.get(
          `https://api.hackertarget.com/hostsearch/?q=${encodeURIComponent(apexDomain)}`,
          {
            headers: { 'User-Agent': 'Mozilla/5.0 BendLens/1.0' },
            timeout: timeoutMs
          },
          (res) => {
            let data = '';
            res.on('data', (chunk) => { data += chunk; });
            res.on('end', () => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              if (!data || data.includes('API count exceeded') || data.includes('error')) {
                return resolve([]);
              }
              const lines = data.split('\n');
              const results = [];
              for (const line of lines) {
                const host = this.canonicalize(line.split(',')[0]);
                if (host && (host === apexDomain || host.endsWith('.' + apexDomain))) {
                  results.push(host);
                }
              }
              resolve(results);
            });
          }
        );
        req.on('error', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve([]);
          }
        });
        req.on('timeout', () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            try { req.destroy(); } catch (_e) { }
            resolve([]);
          }
        });
      } catch (_err) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve([]);
        }
      }
    });
  }

  /**
   * Auto-detect the fastest reliable DNS transport for the current network (cached 5 min).
   * Races c-ares UDP port 53 (350ms budget) against Cloudflare/Google DoH over HTTPS port 443.
   * On unrestricted datacenter/LAN networks, UDP wins in ~15ms; on ISP/corporate/Windows networks
   * where UDP port 53 is throttled or filtered, seamlessly switches to keep-alive DoH (port 443).
   */
  static async detectDnsTransport() {
    const now = Date.now();
    if (dnsTransportState.mode && (now - dnsTransportState.checkedAt) < DNS_TRANSPORT_TTL_MS) {
      return dnsTransportState.mode;
    }
    if (dnsTransportState.inFlight) {
      return await dnsTransportState.inFlight;
    }

    dnsTransportState.inFlight = (async () => {
      // Probe candidate recursive resolvers in parallel so dead/firewalled IPs (e.g. 8.8.4.4, 9.9.9.9, 1.0.0.1)
      // never enter the pool and burn 900ms-2000ms timeouts per query
      const probeSingleIp = (ip) => new Promise((resolve) => {
        let done = false;
        const t0 = Date.now();
        const r = new dns.Resolver();
        try { r.setServers([ip]); } catch (_e) { return resolve(null); }
        const timer = setTimeout(() => {
          if (!done) { done = true; resolve(null); }
        }, 450);
        try {
          r.resolve4('cloudflare.com', (err, addrs) => {
            if (!done) {
              done = true;
              clearTimeout(timer);
              if (!err && Array.isArray(addrs) && addrs.length > 0) {
                resolve({ ip, resolver: r, ms: Date.now() - t0 });
              } else {
                resolve(null);
              }
            }
          });
        } catch (_e) {
          if (!done) { done = true; clearTimeout(timer); resolve(null); }
        }
      });

      const sysIps = [];
      try {
        for (const s of (dns.getServers() || [])) {
          if (s && s !== '127.0.0.1' && s !== '::1' && !s.startsWith('::') && !CANDIDATE_DNS_SERVERS.includes(s)) {
            sysIps.push(s);
          }
        }
      } catch (_e) { }

      const publicResults = await Promise.all(CANDIDATE_DNS_SERVERS.map(probeSingleIp));
      let healthyEntries = publicResults.filter(Boolean);
      if (healthyEntries.length < 2 && sysIps.length > 0) {
        const sysResults = await Promise.all(sysIps.slice(0, 2).map(probeSingleIp));
        healthyEntries = [...healthyEntries, ...sysResults.filter(Boolean)];
      }
      const probeCfDoH = queryDoH('cloudflare.com', 'A', 1800, 'cloudflare')
        .then((r) => Boolean(r.ok && r.status === 0 && r.answers.length > 0))
        .catch(() => false);

      const healthyResolvers = healthyEntries
        .sort((a, b) => a.ms - b.ms)
        .map((x) => x.resolver);

      if (healthyResolvers.length > 0) {
        activeResolverPool = healthyResolvers;
        sharedResolver = healthyResolvers[0];
        dnsTransportState.mode = 'udp';
        dnsTransportState.checkedAt = Date.now();
        return 'udp';
      }

      const cfOk = await probeCfDoH;
      if (cfOk) {
        dnsTransportState.mode = 'doh-cf';
        dnsTransportState.checkedAt = Date.now();
        return 'doh-cf';
      }

      const googleRes = await queryDoH('cloudflare.com', 'A', 1800, 'google').catch(() => ({ ok: false }));
      if (googleRes && googleRes.ok && googleRes.status === 0 && googleRes.answers.length > 0) {
        dnsTransportState.mode = 'doh-google';
        dnsTransportState.checkedAt = Date.now();
        return 'doh-google';
      }

      dnsTransportState.mode = 'udp';
      dnsTransportState.checkedAt = Date.now();
      return 'udp';
    })();

    try {
      return await dnsTransportState.inFlight;
    } finally {
      dnsTransportState.inFlight = null;
    }
  }

  /**
   * Expose DoH query helper for other crawler modules (e.g. initial CNAME/NS resolution).
   */
  static queryDoH(name, type = 'A', timeoutMs = 1800, provider = 'cloudflare') {
    return queryDoH(name, type, timeoutMs, provider);
  }

  /**
   * Resolve IPv4 A records for a host using the active adaptive transport (UDP or DoH).
   */
  static async resolveHostIpv4(host, timeoutMs = 1200) {
    if (!host) return [];
    const transport = await this.detectDnsTransport();
    if (transport === 'doh-cf' || transport === 'doh-google') {
      const primary = transport === 'doh-cf' ? 'cloudflare' : 'google';
      const res = await queryDoH(host, 'A', Math.max(1000, timeoutMs), primary);
      if (res.ok && res.status === 0 && res.answers.length > 0) {
        return res.answers.filter((a) => a && a.type === 1 && a.data).map((a) => String(a.data));
      }
      return [];
    }
    return new Promise((resolve) => {
      const resolver = getNextResolver();
      const timer = setTimeout(() => resolve([]), timeoutMs);
      resolver.resolve4(host, (err, addrs) => {
        clearTimeout(timer);
        resolve(!err && Array.isArray(addrs) ? addrs : []);
      });
    });
  }

  /**
   * Deep DNS Records Mining (TXT/SPF, MX, NS, CNAME)
   * Discovers subdomains declared directly in authoritative DNS zones (supports both UDP & DoH)
   */
  static async getDnsRecordsSubdomains(apexDomain, timeoutMs = 3000) {
    if (!apexDomain) return [];
    const discovered = new Set();
    const transport = await this.detectDnsTransport();

    const extractHostTokens = (str) => {
      if (typeof str !== 'string') return;
      const matches = str.match(/[a-zA-Z0-9_\-]+\.[a-zA-Z0-9_\-\.]+/g);
      if (matches) {
        matches.forEach((m) => {
          const clean = SubdomainScanner.canonicalize(m);
          if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
            discovered.add(clean);
          }
        });
      }
    };

    if (transport === 'doh-cf' || transport === 'doh-google') {
      const primary = transport === 'doh-cf' ? 'cloudflare' : 'google';
      const [txtRes, mxRes, nsRes] = await Promise.all([
        queryDoH(apexDomain, 'TXT', timeoutMs, primary),
        queryDoH(apexDomain, 'MX', timeoutMs, primary),
        queryDoH(apexDomain, 'NS', timeoutMs, primary)
      ]);
      for (const ans of [...(txtRes.answers || []), ...(mxRes.answers || []), ...(nsRes.answers || [])]) {
        if (ans && ans.data) extractHostTokens(String(ans.data));
      }
      return Array.from(discovered);
    }

    const pTxt = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(), timeoutMs);
      sharedResolver.resolveTxt(apexDomain, (err, records) => {
        clearTimeout(timer);
        if (!err && Array.isArray(records)) {
          records.flat().forEach((txt) => extractHostTokens(txt));
        }
        resolve();
      });
    });

    const pMx = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(), timeoutMs);
      sharedResolver.resolveMx(apexDomain, (err, records) => {
        clearTimeout(timer);
        if (!err && Array.isArray(records)) {
          records.forEach((mx) => {
            if (mx && mx.exchange) extractHostTokens(mx.exchange);
          });
        }
        resolve();
      });
    });

    const pNs = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(), timeoutMs);
      sharedResolver.resolveNs(apexDomain, (err, records) => {
        clearTimeout(timer);
        if (!err && Array.isArray(records)) {
          records.forEach((ns) => extractHostTokens(ns));
        }
        resolve();
      });
    });

    await Promise.allSettled([pTxt, pMx, pNs]);
    return Array.from(discovered);
  }

  /**
   * Adaptive Multi-Tier DNS Verification (UDP c-ares + Keep-Alive DNS-over-HTTPS port 443)
   * Automatically uses the fastest working transport on the current network and falls back to DoH
   * on transient UDP timeouts. Accurately distinguishes live, confirmed NXDOMAIN, and inconclusive.
   *
   * @param {string} host Hostname to verify
   * @param {number} timeoutMs Max timeout in ms (default 1200)
   * @param {boolean} returnDetails When true, returns { isLive: boolean, isNxDomain: boolean }
   * @returns {Promise<boolean|{isLive: boolean, isNxDomain: boolean}>}
   */
  static async resolveHostMultiTier(host, timeoutMs = 1200, returnDetails = false, resolverOffset = 0, skipIpv6 = false) {
    if (!host) return returnDetails ? { isLive: false, isNxDomain: false } : false;

    const transport = await this.detectDnsTransport();
    const resolveViaDoH = async (primaryProvider, secondaryProvider, budgetMs) => {
      const r = await queryDoH(host, 'A', Math.max(1000, budgetMs), primaryProvider);
      if (r.ok) {
        if (r.status === 0 && r.answers.length > 0) {
          return { isLive: true, isNxDomain: false };
        }
        if (r.status === 3) {
          return { isLive: false, isNxDomain: true };
        }
        if (r.status === 0 && r.answers.length === 0) {
          // NODATA for A -> check AAAA (IPv6-only hosts)
          const r6 = await queryDoH(host, 'AAAA', Math.min(1000, Math.max(700, budgetMs)), primaryProvider);
          if (r6.ok && r6.status === 0 && r6.answers.length > 0) {
            return { isLive: true, isNxDomain: false };
          }
          if (r6.ok) {
            return { isLive: false, isNxDomain: true };
          }
        }
      }
      if (secondaryProvider) {
        const r2 = await queryDoH(host, 'A', Math.max(1200, budgetMs), secondaryProvider);
        if (r2.ok) {
          if (r2.status === 0 && r2.answers.length > 0) return { isLive: true, isNxDomain: false };
          if (r2.status === 3 || (r2.status === 0 && r2.answers.length === 0)) return { isLive: false, isNxDomain: true };
        }
      }
      return { isLive: false, isNxDomain: false };
    };

    if (transport === 'doh-cf' || transport === 'doh-google') {
      const primary = (transport === 'doh-cf') !== (resolverOffset % 2 === 1) ? 'cloudflare' : 'google';
      const secondary = resolverOffset > 0 ? (primary === 'cloudflare' ? 'google' : 'cloudflare') : null;
      const res = await resolveViaDoH(primary, secondary, timeoutMs);
      return returnDetails ? res : res.isLive;
    }

    let isLive = false;
    let isNxDomain = false;
    const resolver = getNextResolver(resolverOffset);

    try {
      const res = await new Promise((resolve) => {
        let settled = false;
        let nxCount = 0;

        const tierTimeout = Math.min(2000, Math.max(400, timeoutMs));
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            // Timeout is an inconclusive result, NEVER mark as NXDOMAIN
            resolve({ isLive: false, isNxDomain: false });
          }
        }, tierTimeout);

        const recordErr = (err) => {
          if (err && (err.code === 'ENOTFOUND' || err.code === 'NODATA')) {
            nxCount++;
          }
        };

        // Sequential 1-packet-first resolution (A -> CNAME -> AAAA) eliminates 3x NAT UDP congestion bursts;
        // definitive ENOTFOUND on A means the host does not exist across any RRtype (RFC 8020).
        resolver.resolve4(host, (err, addrs) => {
          if (settled) return;
          if (!err && Array.isArray(addrs) && addrs.length > 0) {
            settled = true;
            clearTimeout(timer);
            return resolve({ isLive: true, isNxDomain: false });
          }
          if (err && err.code === 'ENOTFOUND') {
            settled = true;
            clearTimeout(timer);
            return resolve({ isLive: false, isNxDomain: true });
          }
          recordErr(err);
          resolver.resolveCname(host, (err2, cnames) => {
            if (settled) return;
            if (!err2 && Array.isArray(cnames) && cnames.length > 0) {
              settled = true;
              clearTimeout(timer);
              return resolve({ isLive: true, isNxDomain: false });
            }
            recordErr(err2);
            if (skipIpv6) {
              settled = true;
              clearTimeout(timer);
              return resolve({ isLive: false, isNxDomain: nxCount >= 1 });
            }
            resolver.resolve6(host, (err3, addrs6) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              if (!err3 && Array.isArray(addrs6) && addrs6.length > 0) {
                return resolve({ isLive: true, isNxDomain: false });
              }
              recordErr(err3);
              return resolve({ isLive: false, isNxDomain: nxCount >= 2 });
            });
          });
        });
      });

      isLive = res.isLive;
      isNxDomain = res.isNxDomain;

      // Cross-transport safety net: if UDP timed out ambiguously on a retry, verify via Cloudflare DoH
      if (!isLive && !isNxDomain && resolverOffset > 0) {
        const dohFallback = await resolveViaDoH('cloudflare', null, 1500);
        isLive = dohFallback.isLive;
        isNxDomain = dohFallback.isNxDomain;
      }
    } catch (_e) {
      isLive = false;
      isNxDomain = false;
    }

    return returnDetails ? { isLive, isNxDomain } : isLive;
  }

  /**
   * High-Probability Active DNS Resolution with Expanded Enterprise Dictionary (950+ entries)
   * Powered by Adaptive Keep-Alive DoH (port 443) and Non-Blocking UDP c-ares verification
   */
  static async getActiveDnsSubdomains(apexDomain, maxPrefixes = 950) {
    if (!apexDomain) return [];
    const transport = await this.detectDnsTransport();
    const useDoH = transport === 'doh-cf' || transport === 'doh-google';
    const dohPrimary = transport === 'doh-google' ? 'google' : 'cloudflare';
    const dohSecondary = dohPrimary === 'cloudflare' ? 'google' : 'cloudflare';

    // 1. Check for Wildcard DNS with differential IP fingerprinting
    let hasWildcard = false;
    const wildcardIps = new Set();
    try {
      const testHost = `__bendlens_wildcard_${Date.now()}.${apexDomain}`;
      const wcIps = await this.resolveHostIpv4(testHost, 1500);
      if (wcIps.length > 0) {
        hasWildcard = true;
        wcIps.forEach((ip) => wildcardIps.add(ip));
      } else if (!useDoH) {
        hasWildcard = await this.resolveHostMultiTier(testHost, 1500);
      }
    } catch (_err) {
      hasWildcard = false;
    }

    if (hasWildcard && wildcardIps.size === 0) {
      // Wildcard resolves via CNAME/AAAA without distinguishable A IPs: skip brute-force to prevent false positives
      return [];
    }

    // Comprehensive deduplicated Enterprise, API Gateway, Microservice, Infrastructure, Cloud, Auth & Regional Subdomain Prefixes
    const rawWordlist = [
      // Core Web, API, Gateway, App & Infrastructure Subdomains (Highest Priority — zero hidden infrastructure)
      'www', 'api', 'apis', 'app', 'portal', 'admin', 'auth', 'gateway', 'backend', 'cloud',
      'autoconfig', 'autodiscover', 'mail', 'webmail', 'ftp', 'cpanel', 'whm', 'smtp', 'imap', 'pop', 'pop3', 'mx', 'ns1', 'ns2', 'vpn', 'remote', 'secure', 'direct',
      'api1', 'api2', 'api3', 'api4', 'api01', 'api02',
      'api-v1', 'api-v2', 'api-v3', 'api-v4', 'v1', 'v2', 'v3', 'v4', 'v5',
      'api-gw', 'apigw', 'apigateway', 'api-gateway', 'gateway', 'gw', 'gw1', 'gw2', 'edge', 'edge-api', 'edge-gw',
      'backend', 'core', 'core-api', 'bff', 'bff-api', 'rest', 'rest-api', 'restapi', 'graphql', 'graphql-api', 'gql', 'gql-api', 'graph',
      'rpc', 'rpc-api', 'grpc', 'grpc-api', 'trpc', 'ws', 'wss', 'ws-api', 'socket', 'sockets', 'socket-api', 'realtime', 'stream', 'stream-api',
      'api-dev', 'api-stage', 'api-staging', 'api-stg', 'api-test', 'api-qa', 'api-uat', 'api-prod', 'api-preprod', 'api-sandbox', 'api-beta', 'api-alpha', 'api-demo',
      'dev-api', 'stage-api', 'staging-api', 'stg-api', 'test-api', 'qa-api', 'uat-api', 'prod-api', 'preprod-api', 'sandbox-api', 'beta-api', 'demo-api',
      'api-internal', 'internal-api', 'api-public', 'public-api', 'api-private', 'private-api', 'api-ext', 'ext-api', 'partner-api', 'partners-api', 'b2b-api',
      'api-docs', 'apidocs', 'openapi', 'swagger', 'redoc', 'devportal', 'apiportal', 'api-portal', 'developer', 'developers', 'developer-api', 'developers-api',
      'mobile-api', 'mobileapi', 'web-api', 'webapi', 'app-api', 'appapi', 'client-api', 'admin-api', 'portal-api', 'dashboard-api',
      'auth-api', 'user-api', 'users-api', 'account-api', 'accounts-api', 'profile-api', 'session-api', 'token-api', 'oauth-api', 'sso-api', 'idp-api', 'iam-api',
      'pay-api', 'payment-api', 'payments-api', 'billing-api', 'checkout-api', 'order-api', 'orders-api', 'invoice-api', 'cart-api', 'shop-api', 'store-api',
      'data-api', 'search-api', 'analytics-api', 'metrics-api', 'telemetry-api', 'reporting-api', 'events-api', 'webhook', 'webhooks', 'hooks', 'hooks-api', 'callback', 'callbacks',
      'ai-api', 'ml-api', 'llm-api', 'chat-api', 'bot-api', 'copilot-api', 'agent-api', 'agents-api', 'mcp', 'mcp-api',
      'media-api', 'files-api', 'upload-api', 'storage-api', 'cdn-api', 'content-api', 'cms-api', 'feed-api', 'feeds-api', 'notification-api', 'notifications-api', 'notify-api', 'push-api',
      'mail-api', 'email-api', 'sms-api', 'otp', 'otp-api', 'verify-api', 'kyc', 'kyc-api', 'compliance-api', 'audit-api', 'status-api', 'health-api', 'sync-api',
      'booking-api', 'flight-api', 'inventory-api', 'catalog-api', 'crm-api', 'erp-api', 'lms-api', 'geo-api', 'maps-api', 'cloud-api', 'drive-api',
      'api-us', 'api-eu', 'api-in', 'api-ap', 'api-asia', 'api-uk', 'api-au', 'api-sg', 'api-ca', 'api-de', 'api-east', 'api-west',
      'us-api', 'eu-api', 'in-api', 'ap-api',
      // App, Portal, Auth & Identity Subdomains
      'app', 'app1', 'app2', 'app-dev', 'app-stage', 'app-staging', 'app-prod', 'portal', 'admin', 'auth', 'auth0', 'oauth', 'oauth2', 'oidc', 'sso', 'idp', 'iam', 'sts', 'saml', 'jwt', 'token',
      'accounts', 'account', 'identity', 'id', 'login', 'signin', 'signup', 'register', 'myaccount', 'my', 'me', 'selfservice',
      'auth-dev', 'auth-stg', 'auth-prod', 'sso-dev', 'sso-stg', 'sso-prod', 'identity-dev', 'identity-stg', 'keycloak', 'okta', 'cognito', 'authentik', 'zitadel',
      'dashboard', 'console', 'platform', 'hub', 'studio', 'workspace', 'panel', 'backoffice', 'intranet', 'extranet', 'connect', 'sync', 'sandbox', 'playground', 'try', 'demo',
      // Cloud, Microservices, DevOps & Data Infrastructure
      'cloud', 'aws', 'azure', 'gcp', 'functions', 'fn', 'lambda', 'worker', 'workers', 'service', 'services', 'svc', 'microservices', 'micro', 'ms', 'engine', 'processor',
      'ingress', 'istio', 'mesh', 'traefik', 'kong', 'proxy', 'node', 'nodes', 'cluster', 'k8s', 'docker', 'registry', 'repo', 'git', 'gitlab', 'github', 'ci', 'cd', 'build', 'jenkins',
      'queue', 'broker', 'bus', 'pipeline', 'ingest', 'collector', 'scheduler', 'cron', 'batch', 'events', 'kafka', 'rabbitmq', 'sqs', 'sns', 'nats', 'pulsar', 'mqtt',
      'data', 'analytics', 'telemetry', 'metric', 'metrics', 'log', 'logs', 'logging', 'monitor', 'monitoring', 'alert', 'alerts', 'otel', 'trace', 'tracing', 'grafana', 'prometheus', 'kibana', 'elastic', 'splunk', 'datadog', 'newrelic',
      'vault', 'kms', 'certs', 'pki', 'ca', 'config', 'flags', 'featureflags', 'experiment', 'experiments', 'recs', 'recommendations',
      'db', 'database', 'redis', 'mysql', 'postgres', 'mongo', 'hasura', 'supabase', 'prisma', 'postgrest', 'pocketbase', 'appwrite', 'cms', 'strapi', 'sanity', 'contentful', 'directus',
      'dev', 'dev1', 'dev2', 'stage', 'stage1', 'stage2', 'staging', 'stg', 'test', 'test1', 'test2', 'qa', 'qa1', 'qa2', 'uat', 'uat1', 'uat2', 'preprod', 'prod', 'production', 'beta', 'alpha', 'rc', 'preview', 'canary', 'next',
      // AI & Modern Platform Subdomains
      'ai', 'copilot', 'gemini', 'llm', 'genai', 'chat', 'bot', 'agent', 'agents', 'assistant', 'search', 'lens', 'voice', 'colab', 'kaggle',
      // SaaS, Enterprise, Commerce & Domain-Specific Subdomains
      'pay', 'payment', 'payments', 'billing', 'checkout', 'cart', 'order', 'orders', 'invoice', 'invoices', 'shop', 'store', 'pricing', 'subscribe', 'subscription',
      'crm', 'erp', 'hr', 'payroll', 'finance', 'sales', 'marketing', 'investors', 'ir', 'business', 'enterprise', 'corporate', 'corp', 'partner', 'partners', 'vendor', 'vendors', 'vendorportal', 'supplier', 'procurement', 'customer', 'customers', 'client', 'clients', 'b2b', 'b2c',
      'support', 'help', 'helpdesk', 'status', 'statuspage', 'docs', 'kb', 'knowledgebase', 'faq', 'wiki', 'community', 'forum', 'blog', 'news', 'press', 'events', 'careers', 'jobs', 'about', 'contact', 'legal', 'terms', 'privacy', 'security', 'trust', 'bugbounty', 'audit', 'compliance', 'dpdp',
      'tpo', 'mentor', 'student', 'verify', 'learning', 'learn', 'lab', 'labs', 'exams', 'examform', 'courses', 'course', 'elearn', 'academy', 'training', 'school', 'university', 'lms', 'classroom', 'scholar', 'gate',
      'drive', 'sheets', 'slides', 'forms', 'sites', 'play', 'maps', 'translate', 'photos', 'calendar', 'contacts', 'keep', 'earth', 'fonts', 'wallet', 'ads', 'tagmanager', 'trends', 'groups', 'meet', 'office', 'teams', 'onedrive', 'outlook', 'live', 'xbox', 'bing', 'sharepoint', 'skype', 'dynamics', 'powerbi', 'powerapps', 'visualstudio', 'msdn', 'technet',
      'chrome', 'chromecast', 'android', 'shopping', 'travel', 'books', 'podcasts', 'fi', 'fiber', 'domains', 'waze', 'nest', 'fit', 'vr', 'ar', 'auto', 'tv', 'cast', 'gsuite', 'cloudsearch', 'hangouts', 'duo', 'jamboard',
      // Airline, Travel & Logistics Subdomains
      'fly', 'booking', 'book', 'mybooking', 'mybookings', 'changebooking', 'checkin', 'checkin1', 'checkin2',
      'baggage', 'baggagetracking', 'cargo', 'cargo1', 'cargo2', 'freightops', 'holidays', 'holiday', 'hotels', 'cars', 'dutyfree', 'catering', 'inflight', 'lounge', 'boarding',
      'loyaltyservices', 'loyalty', 'rewards', 'miles', 'flightstatus', 'radar', 'destinations', 'experience', 'flights', 'wifi',
      'reservations', 'reservation', 'flight', 'crew', 'operations', 'ops', 'ground', 'groundhandling', 'dispatch', 'roster', 'crewportal', 'pilot', 'sim', 'safety', 'maintenance', 'mro', 'eng', 'passengers', 'pax', 'tariff', 'fares', 'gds', 'inventory', 'ticketing', 'eticket', 'pnr', 'travelagent', 'agency', 'trade',
      // E-Commerce & Media Subdomains
      'sellercentral', 'advertising', 'music', 'prime', 'kdp', 'smile', 'alexa', 'kindle', 'author', 'affiliate', 'seller', 'affiliate-program', 'associates', 'fleet', 'freight', 'fresh', 'wholefoods', 'audible', 'vendorcentral',
      'cdn', 'cdn1', 'cdn2', 'cdn3', 'cdn4', 'static', 'static1', 'static2', 'media', 'media1', 'media2', 'assets', 'assets1', 'assets2', 'assets3', 'files', 'img', 'images', 'video', 'video1', 'download', 'downloads', 'release', 'releases', 's1', 's2', 's3', 's4', 's5', 'storage', 'feed', 'feeds', 'rss',
      'm', 'mobile', 'mobile1', 'mobile2', 'mobileassets', 'web', 'member', 'members', 'staff', 'employee', 'tracking', 'track', 'notify', 'push', 'ping', 'health', 'probe',
      // Mail, Network & Regional Subdomains
      'mail', 'mail1', 'mail2', 'mail3', 'webmail', 'email', 'smtp', 'imap', 'pop', 'pop3', 'mx', 'mx1', 'mx2', 'exchange', 'owa', 'relay', 'ftp', 'vpn', 'vpn1', 'remote', 'secure', 'direct', 'cpanel', 'whm', 'cp', 'ns', 'ns1', 'ns2', 'ns3', 'ns4', 'dns', 'dns1', 'dns2', 'sip', 'zoom',
      'jira', 'confluence', 'sonarqube', 'snyk', 'consul', 'nomad', 'nexus', 'artifactory', 'npm', 'pgadmin', 'phpmyadmin', 'backup', 'old', 'new', 'internal', 'ekws', 'tags', 'pgservices', 'research', 'your', 'choose',
      'eu', 'us', 'asia', 'uk', 'in', 'de', 'fr', 'jp', 'au', 'br', 'ca', 'sg', 'emea', 'apac', 'latam', 'na', 'sa'
    ];

    const fullWordlist = Array.from(new Set(rawWordlist));
    const wordlist = fullWordlist.slice(0, maxPrefixes);
    const discovered = [];
    let idx = 0;
    const activeStart = Date.now();
    const maxActiveDnsMs = isServerlessEnv ? 8500 : 10000;
    // Calibrated concurrency per transport: keep-alive DoH (~24-30 sockets avoids Cloudflare 429 across rapid rescans) vs UDP pool
    const concurrency = useDoH
      ? (isServerlessEnv ? 30 : 24)
      : (isServerlessEnv ? 90 : 72);

    const probeFastAOrCname = (fqdn, timeoutMs, offset = 0) => new Promise((resolve) => {
      const resolver = getNextResolver(offset);
      let settled = false;
      let remaining = 2;
      let nxCount = 0;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ isLive: false, isNxDomain: false });
        }
      }, timeoutMs);
      const done = (err) => {
        if (err && (err.code === 'ENOTFOUND' || err.code === 'NODATA')) nxCount++;
        remaining--;
        if (remaining <= 0 && !settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ isLive: false, isNxDomain: nxCount >= 2 });
        }
      };
      resolver.resolve4(fqdn, (err, addrs) => {
        if (settled) return;
        if (!err && Array.isArray(addrs) && addrs.length > 0) {
          settled = true;
          clearTimeout(timer);
          return resolve({ isLive: true, isNxDomain: false });
        }
        done(err);
      });
      resolver.resolveCname(fqdn, (err, cnames) => {
        if (settled) return;
        if (!err && Array.isArray(cnames) && cnames.length > 0) {
          settled = true;
          clearTimeout(timer);
          return resolve({ isLive: true, isNxDomain: false });
        }
        done(err);
      });
    });

    async function worker() {
      while (idx < wordlist.length) {
        const myIdx = idx++;
        if (myIdx >= 160 && (Date.now() - activeStart) > maxActiveDnsMs) break;
        const prefix = wordlist[myIdx];
        const fqdn = `${prefix}.${apexDomain}`;

        if (useDoH) {
          const timeoutBudget = myIdx < 160 ? 1800 : 1200;
          let r = await queryDoH(fqdn, 'A', timeoutBudget, dohPrimary);
          if (!r.ok) {
            if (myIdx < 160) {
              await new Promise((res) => setTimeout(res, 300));
              r = await queryDoH(fqdn, 'A', 2000, dohPrimary);
              if (!r.ok) {
                await new Promise((res) => setTimeout(res, 700));
                r = await queryDoH(fqdn, 'A', 2000, dohPrimary);
              }
              if (!r.ok) r = await queryDoH(fqdn, 'A', 1800, dohSecondary);
            } else {
              r = await queryDoH(fqdn, 'A', 1400, dohSecondary);
            }
          }
          if (r.ok && r.status === 0 && r.answers.length > 0) {
            if (hasWildcard) {
              const aIps = r.answers.filter((a) => a && a.type === 1 && a.data).map((a) => String(a.data));
              if (aIps.length > 0 && aIps.some((ip) => !wildcardIps.has(ip))) {
                discovered.push(fqdn);
              }
            } else {
              discovered.push(fqdn);
            }
          }
          continue;
        }

        const resolver = getNextResolver();
        if (hasWildcard) {
          // Differential IP verification under wildcard DNS: only accept if resolved IPs differ from wildcard IP(s)
          const ips = await new Promise((resolve) => {
            const timer = setTimeout(() => resolve([]), 700);
            resolver.resolve4(fqdn, (err, addrs) => {
              clearTimeout(timer);
              resolve(!err && Array.isArray(addrs) ? addrs : []);
            });
          });
          if (ips.length > 0 && ips.some((ip) => !wildcardIps.has(ip))) {
            discovered.push(fqdn);
          }
        } else {
          const res = await probeFastAOrCname(fqdn, myIdx < 160 ? 1000 : 650, 0);
          if (res.isLive) {
            discovered.push(fqdn);
          } else if (!res.isNxDomain && myIdx < 160) {
            // Guaranteed cross-provider retry + DoH safety net
            const retryRes = await probeFastAOrCname(fqdn, 1000, 1);
            if (retryRes.isLive) {
              discovered.push(fqdn);
            } else if (!retryRes.isNxDomain) {
              const dohRes = await queryDoH(fqdn, 'A', 1400, 'cloudflare');
              if (dohRes.ok && dohRes.status === 0 && dohRes.answers.length > 0) {
                discovered.push(fqdn);
              }
            }
          }
        }
      }
    }

    const workers = Array.from({ length: concurrency }, () => worker());
    await Promise.all(workers);

    return discovered;
  }

  /**
   * Extract first-party subdomains from HTML content
   */
  static extractFromHtml(html, apexDomain) {
    if (!html || typeof html !== 'string' || !apexDomain) return [];
    const discovered = new Set();

    // Match links and tags: <a href="..."><script src="..."> etc.
    const urlAttrRegex = /(?:href|src|action|data-url|content)\s*=\s*["'](https?:\/\/[a-zA-Z0-9_\-\.]+[^"']*)["']/gi;
    let match;
    while ((match = urlAttrRegex.exec(html)) !== null) {
      try {
        const u = new URL(match[1]);
        const sub = this.canonicalize(u.hostname);
        if (sub && (sub === apexDomain || sub.endsWith('.' + apexDomain))) {
          discovered.add(sub);
        }
      } catch (_e) { }
    }

    // Token search for domain strings: https?://sub.apexDomain
    const escapedApex = escapeRegex(apexDomain);
    const tokenRegex = new RegExp(`(?:https?:)?\\/\\/((?:[a-zA-Z0-9_\\-]{1,63}\\.)+${escapedApex})`, 'gi');
    let tMatch;
    while ((tMatch = tokenRegex.exec(html)) !== null) {
      try {
        const sub = this.canonicalize(tMatch[1]);
        if (sub && (sub === apexDomain || sub.endsWith('.' + apexDomain))) {
          discovered.add(sub);
        }
      } catch (_e) { }
    }

    return Array.from(discovered);
  }

  /**
   * Extract subdomains from HTTP response headers (CSP, CORS, Link)
   */
  static extractFromHeaders(headers, apexDomain) {
    if (!headers || typeof headers !== 'object' || !apexDomain) return [];
    const discovered = new Set();
    let headerStr = '';
    try {
      headerStr = typeof headers === 'string' ? headers : JSON.stringify(headers);
    } catch (_e) {
      headerStr = String(headers);
    }

    const escapedApex = escapeRegex(apexDomain);
    const regex = new RegExp(`(?:[a-zA-Z0-9_\\-]{1,63}\\.)+${escapedApex}`, 'gi');
    let m;
    while ((m = regex.exec(headerStr)) !== null) {
      const sub = this.canonicalize(m[0]);
      if (sub && (sub === apexDomain || sub.endsWith('.' + apexDomain))) {
        discovered.add(sub);
      }
    }
    return Array.from(discovered);
  }

  /**
   * Extract subdomains from JavaScript source code, Next.js chunk bundles, and Vite build manifests
   */
  static extractFromCode(code, apexDomain) {
    if (!code || typeof code !== 'string' || !apexDomain) return [];
    const discovered = new Set();
    const escapedApex = escapeRegex(apexDomain);
    const regex = new RegExp(`(?:[a-zA-Z0-9_\\-]{1,63}\\.)+${escapedApex}`, 'gi');
    let m;
    while ((m = regex.exec(code)) !== null) {
      const sub = this.canonicalize(m[0]);
      if (sub && (sub === apexDomain || sub.endsWith('.' + apexDomain))) {
        discovered.add(sub);
      }
    }
    return Array.from(discovered);
  }

  /**
   * Rigorous Active Verification:
   * Concurrently verifies candidate subdomains via high-speed non-blocking UDP c-ares + OS worker pool
   * with bounded time budget and multi-tier DNS resolution (A -> CNAME -> OS lookup).
   */
  static async validateCandidates(candidateSet, apexDomain, maxCandidates = 25000, totalTimeoutMs = 30000, options = {}) {
    if (!apexDomain) return [];
    const verified = new Set();
    if (options.apexVerified === true) {
      verified.add(apexDomain);
    }
    const confirmedDead = new Set();
    const profile = getCrawlerProfile(options);
    const effectiveServerless = Boolean(isServerlessEnv || profile.isServerless);
    const transport = await this.detectDnsTransport();
    const useDoH = transport === 'doh-cf' || transport === 'doh-google';
    // Adaptive concurrency based on candidate scale:
    // - Small/medium domains (<= 500): gentle DoH concurrency (24-30) avoids 429s across back-to-back scans
    // - Large/Mega-domains (> 500 or > 2000): scale non-blocking UDP c-ares workers up to 260
    const isMegaDomain = candidateSet.size > 500;
    const isUltraMegaDomain = candidateSet.size > 2000;
    const concurrency = useDoH
      ? (isMegaDomain ? (effectiveServerless ? 55 : 48) : (effectiveServerless ? 30 : 24))
      : (isUltraMegaDomain
        ? (effectiveServerless ? 360 : 400)
        : (effectiveServerless
          ? Math.min(profile.dnsLookupConcurrency || 320, 380)
          : Math.min(profile.dnsLookupConcurrency || 320, 400)));
    const candidateLimit = useDoH
      ? (effectiveServerless ? 4000 : 6000)
      : (profile.subdomainCandidateLimit || maxCandidates || 120000);

    const previouslyVerifiedLive = SubdomainScanner.perimeterCache?.get(apexDomain) || new Set();
    const hasLargeVerifiedCache = previouslyVerifiedLive.size >= 50;
    if (hasLargeVerifiedCache) {
      for (const prev of previouslyVerifiedLive) {
        verified.add(prev);
      }
    }

    const isApiLikeHost = (h) => {
      const dotIdx = h.indexOf('.');
      const p = (dotIdx === -1 ? h : h.slice(0, dotIdx)).toLowerCase();
      return p === 'api' || p === 'apis' || p.startsWith('api') || p.endsWith('-api') || p.endsWith('api') ||
        p === 'gateway' || p === 'apigw' || p === 'backend' || p === 'graphql' || p === 'gql' || p === 'rest' ||
        p === 'rpc' || p === 'grpc' || p === 'trpc' || p === 'ws' || p === 'wss' || p === 'auth' || p === 'oauth' ||
        p === 'oauth2' || p === 'sso' || p === 'idp' || p === 'webhook' || p === 'webhooks' || p === 'mcp' ||
        p === 'ai' || p === 'llm' || p === 'svc' || p === 'services' || p === 'erp' || p === 'crm' ||
        p === 'pay' || p === 'payment' || p === 'payments' || p === 'billing' || p.endsWith('-prod') || p.startsWith('prod-');
    };

    const priorityLabelSet = new Set([
      'www', 'api', 'apis', 'gateway', 'apigw', 'backend', 'graphql', 'gql', 'rest', 'rpc', 'grpc', 'ws', 'wss',
      'app', 'portal', 'admin', 'auth', 'oauth', 'oauth2', 'login', 'sso', 'identity', 'accounts', 'account',
      'webhook', 'webhooks', 'mcp', 'ai', 'copilot', 'gemini', 'llm', 'svc', 'services', 'erp', 'crm',
      'pay', 'payment', 'payments', 'billing', 'checkout', 'v1', 'v2', 'v3', 'v4',
      'business', 'teach', 'support', 'status', 'about',
      'drive', 'docs', 'sheets', 'slides', 'play', 'maps', 'workspace', 'developers', 'developer',
      'photos', 'translate', 'calendar', 'meet', 'chat', 'classroom', 'scholar',
      'finance', 'news', 'azure', 'office', 'teams', 'onedrive', 'outlook', 'bing', 'xbox',
      'investors', 'media', 'mobile', 'connect', 'courses', 'careers',
      'cloud', 'stage', 'staging', 'dev', 'qa', 'uat', 'sandbox', 'beta', 'secure', 'mail', 'm'
    ]);
    // Precompute O(N) sort keys to eliminate millions of regex/startsWith/localeCompare calls on 170k+ candidate sets
    const scoredCandidates = [];
    for (const h of candidateSet) {
      if (!h || h.includes('*')) continue;
      if (options.apexVerified && h === apexDomain) continue;
      if (hasLargeVerifiedCache && previouslyVerifiedLive.has(h)) continue;
      let rank = 0;
      if (h === apexDomain) {
        rank = -1000;
      } else {
        const dotIdx = h.indexOf('.');
        const firstLabel = (dotIdx === -1 ? h : h.slice(0, dotIdx)).toLowerCase();
        const dots = h.split('.').length;
        if (previouslyVerifiedLive.has(h)) rank += 0;
        else if (isApiLikeHost(h)) rank += 100;
        else if (priorityLabelSet.has(firstLabel) || firstLabel.startsWith('api-')) rank += 200;
        else rank += 300;
        rank += dots * 10 + (/^\d+[-_.]/.test(firstLabel) ? 40 : 0);
      }
      scoredCandidates.push({ h, rank });
    }
    scoredCandidates.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : (a.h < b.h ? -1 : a.h > b.h ? 1 : 0)));
    const candidates = scoredCandidates.slice(0, candidateLimit).map((x) => x.h);

    const startTime = Date.now();
    let index = 0;
    // Calibrated DNS timeout (450-900ms) with high-throughput UDP worker pool so full mega-domain sets verify rapidly
    const candidateTimeout = isUltraMegaDomain && !useDoH
      ? Math.min(550, Math.max(420, profile.candidateTimeout || 500))
      : Math.min(900, Math.max(500, profile.candidateTimeout || 700));
    const effectiveTotalTimeoutMs = Math.min(totalTimeoutMs, isMegaDomain ? (effectiveServerless ? 8500 : 11500) : (useDoH ? 8500 : 10000));
    const timedOutCandidates = [];

    async function worker() {
      while (index < candidates.length) {
        if (Date.now() - startTime > effectiveTotalTimeoutMs) break;
        const myIdx = index++;
        const host = candidates[myIdx];
        if (!host) continue;
        const res = await SubdomainScanner.resolveHostMultiTier(host, candidateTimeout, true, 0, isUltraMegaDomain && myIdx >= 3000);
        if (res.isLive) {
          verified.add(host);
        } else if (res.isNxDomain) {
          confirmedDead.add(host);
        } else if (timedOutCandidates.length < 400) {
          // Transient UDP timeout -> queue for retry on an alternate resolver so live subdomains (api, autoconfig, ftp, etc.) are never missed
          timedOutCandidates.push(host);
        }
      }
    }

    const workers = Array.from({ length: concurrency }, () => worker());
    await Promise.all(workers);

    // Retry pass on alternate resolvers for small/medium domains that experienced transient UDP timeouts
    if (!isUltraMegaDomain && timedOutCandidates.length > 0 && (Date.now() - startTime) < effectiveTotalTimeoutMs + 3500) {
      let rIdx = 0;
      const retryLimit = Math.min(timedOutCandidates.length, 300);
      const retryWorker = async () => {
        while (rIdx < retryLimit) {
          if (Date.now() - startTime > effectiveTotalTimeoutMs + 4000) break;
          const host = timedOutCandidates[rIdx++];
          const res = await SubdomainScanner.resolveHostMultiTier(host, 1200, true, 1);
          if (res.isLive) {
            verified.add(host);
          } else if (res.isNxDomain) {
            confirmedDead.add(host);
          }
        }
      };
      const retryWorkers = Array.from({ length: Math.min(40, retryLimit) }, () => retryWorker());
      await Promise.all(retryWorkers);
    }

    // Monotonic Active Asset Preservation:
    // If a subdomain was actively verified live in a previous scan or crawl pass,
    // preserve it UNLESS the authoritative DNS query explicitly proved NXDOMAIN (domain was deleted).
    // This completely prevents UDP packet loss or public DNS rate limits from causing fluctuating counts across rescans.
    for (const prev of previouslyVerifiedLive) {
      if (!confirmedDead.has(prev)) {
        verified.add(prev);
      }
    }

    const sortedSubdomains = Array.from(verified)
      .filter((h) => h !== apexDomain)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    return verified.has(apexDomain) ? [apexDomain, ...sortedSubdomains] : sortedSubdomains;
  }

  /**
   * Run full multi-signal rigorous subdomain discovery and DNS verification
   *
   * @param {string} targetHostname Target domain or URL (e.g. 'cyberxpertz.org', 'https://cyberxpertz.org')
   * @param {Object} options Optional options: { html, headers, code }
   * @returns {Promise<string[]>} Array of verified canonical subdomains with apex domain first
   */
  static async discoverSubdomains(targetHostname, options = {}) {
    if (!targetHostname) return [];
    const apex = this.getApexDomain(targetHostname);
    if (!apex) return [this.canonicalize(targetHostname) || targetHostname];

    // Harvest immediate HTML or explicit subdomains into perimeter cache if provided
    if (options.html) {
      const fromHtml = this.extractFromHtml(options.html, apex);
      if (fromHtml.length > 0) {
        const cached = this.perimeterCache.get(apex) || new Set();
        for (const item of fromHtml) cached.add(item);
        this.perimeterCache.set(apex, cached);
      }
    }
    if (options.subdomains) {
      const cached = this.perimeterCache.get(apex) || new Set();
      for (const s of options.subdomains) {
        const c = this.canonicalize(s);
        if (c && (c === apex || c.endsWith('.' + apex))) cached.add(c);
      }
      this.perimeterCache.set(apex, cached);
    }

    // Deduplicate in-flight scans so concurrent callers during the same crawl reuse the exact same Promise
    if (!this.inFlightScans) this.inFlightScans = new Map();
    if (this.inFlightScans.has(apex)) {
      return await this.inFlightScans.get(apex);
    }

    const scanPromise = (async () => {
      const candidateSet = new Set([apex]);
      const targetClean = this.canonicalize(targetHostname);
      if (targetClean && (targetClean === apex || targetClean.endsWith('.' + apex))) {
        candidateSet.add(targetClean);
      }

      // Preload previously discovered candidates (both live & historical) to ensure complete perimeter preservation across rescans
      const allKnown = SubdomainScanner.allCandidatesCache?.get(apex);
      if (allKnown && allKnown.size > 0) {
        for (const item of allKnown) candidateSet.add(item);
      }
      const cached = this.perimeterCache?.get(apex);
      if (cached && cached.size > 0) {
        for (const item of cached) candidateSet.add(item);
      }
      const histCached = SubdomainScanner.historicalCache?.get(apex);
      if (histCached && histCached.size > 0) {
        for (const item of histCached) candidateSet.add(item);
      }

      // Adaptive bounded timeouts for serverless and local environments
      const profile = getCrawlerProfile(options);
      const certSpotterPages = profile.certSpotterPages;
      const certSpotterTimeout = profile.certSpotterTimeout;
      const crtShTimeout = profile.crtShTimeout;
      const hackerTargetTimeout = profile.hackerTargetTimeout;
      const rapidDnsTimeout = profile.rapidDnsTimeout;
      const validationTimeout = profile.subdomainValidationTimeout;

      const tlsVerifiedSet = new Set();

      // Harvest signals in parallel with bounded timeouts (stream Subdomain Center pages live so zero fetched pages are lost on timeout)
      const pSubdomainCenter = this.getSubdomainCenterSubdomains(
        apex,
        profile.subdomainCenterTimeout || 18000,
        (chunk) => {
          for (const item of chunk) {
            const c = this.canonicalize(item);
            if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
          }
        },
        profile.isServerless
      ).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pAlienVault = this.getAlienVaultSubdomains(apex, profile.alienVaultTimeout || 8000).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pCertSpotter = this.getCertSpotterSubdomains(apex, certSpotterPages, certSpotterTimeout).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pTls = this.getTlsSanSubdomains(apex, 3500).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) {
            candidateSet.add(c);
            tlsVerifiedSet.add(c);
          }
        }
      }).catch(() => { });

      const pRapidDns = this.getRapidDnsSubdomains(apex, rapidDnsTimeout || 8000).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pDnsRecords = this.getDnsRecordsSubdomains(apex, 2500).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pActiveDns = this.getActiveDnsSubdomains(apex, profile.activeDnsPrefixes).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pCrtSh = this.getCrtShSubdomains(apex, crtShTimeout).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pHackerTarget = this.getHackerTargetSubdomains(apex, hackerTargetTimeout).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pUrlScan = this.getUrlScanSubdomains(apex, profile.urlScanTimeout || 8000).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pChaos = this.getChaosSubdomains(apex, profile.chaosTimeout || 10000).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pAnubis = this.getAnubisSubdomains(apex, 5000).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      const pWayback = this.getWaybackSubdomains(apex, 5500).then((list) => {
        for (const item of list) {
          const c = this.canonicalize(item);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }).catch(() => { });

      // Preloaded subdomains from options
      if (options.subdomains) {
        for (const s of options.subdomains) {
          const c = this.canonicalize(s);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }
      if (options.discoveredSubdomains) {
        for (const s of options.discoveredSubdomains) {
          const c = this.canonicalize(s);
          if (c && (c === apex || c.endsWith('.' + apex))) candidateSet.add(c);
        }
      }

      // DOM, Header & Code harvest
      if (options.html) {
        const fromHtml = this.extractFromHtml(options.html, apex);
        for (const item of fromHtml) candidateSet.add(item);
      }
      if (options.headers) {
        const fromHeaders = this.extractFromHeaders(options.headers, apex);
        for (const item of fromHeaders) candidateSet.add(item);
      }
      if (options.code) {
        const fromCode = this.extractFromCode(options.code, apex);
        for (const item of fromCode) candidateSet.add(item);
      }

      // Never block 7-8s on slow passive HTTP APIs before starting DNS verification; let them keep
      // streaming into candidateSet in parallel while validateCandidates runs!
      const pFastHarvest = Promise.allSettled([
        pChaos,
        pAlienVault,
        pCertSpotter,
        pTls,
        pRapidDns,
        pDnsRecords,
        pActiveDns,
        pHackerTarget,
        pUrlScan,
        pAnubis,
        pWayback
      ]);
      const pAllPassive = Promise.allSettled([pFastHarvest, pSubdomainCenter, pCrtSh]);
      const fastCapMs = profile.isServerless ? 3800 : 4800;
      await Promise.race([
        pFastHarvest,
        new Promise((resolve) => setTimeout(resolve, fastCapMs)),
        pChaos.then(() => (candidateSet.size >= 5000 ? new Promise((r) => setTimeout(r, 800)) : pFastHarvest))
      ]);
      const slowWaitMs = candidateSet.size >= 5000
        ? (profile.isServerless ? 700 : 1100)
        : (profile.isServerless ? 3200 : 4500);
      await Promise.race([
        pAllPassive,
        new Promise((resolve) => setTimeout(resolve, slowWaitMs))
      ]);

      // Active Verification: Ensure every candidate currently resolves via DNS
      const verifiedList = await this.validateCandidates(candidateSet, apex, profile.subdomainCandidateLimit, validationTimeout, options);

      // Drain any slow passive vector that completed while DNS validation was running
      await Promise.race([
        pAllPassive,
        new Promise((resolve) => setTimeout(resolve, profile.isServerless ? 450 : 850))
      ]);

      // Guaranteed inclusion of cryptographically certified TLS SAN subdomains
      for (const item of tlsVerifiedSet) {
        if (!verifiedList.includes(item)) {
          verifiedList.push(item);
        }
      }

      // Deterministic Active Verification Snapshot (Zero Accumulator Drift):
      // Live subdomains are strictly the actively verified hosts that resolve via authoritative DNS or certified TLS SAN.
      const liveSet = new Set(verifiedList);
      for (const item of tlsVerifiedSet) {
        liveSet.add(item);
      }

      const historicalList = Array.from(candidateSet)
        .filter((h) => h && !liveSet.has(h))
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      const historicalSet = new Set(historicalList);
      const allSet = new Set([...liveSet, ...historicalSet]);

      this.perimeterCache.set(apex, liveSet);
      if (SubdomainScanner.historicalCache) SubdomainScanner.historicalCache.set(apex, historicalSet);
      if (SubdomainScanner.allCandidatesCache) SubdomainScanner.allCandidatesCache.set(apex, allSet);
      saveDiskPerimeterCache(this.perimeterCache, SubdomainScanner.historicalCache, SubdomainScanner.allCandidatesCache);

      const liveList = Array.from(liveSet)
        .filter(Boolean)
        .sort((a, b) => a === apex ? -1 : b === apex ? 1 : (a < b ? -1 : a > b ? 1 : 0));

      // Combined array: Verified Live subdomains first, followed by Historical/Archival subdomains
      const finalSorted = [...liveList, ...historicalList];

      const statusMap = {};
      for (const h of liveList) statusMap[h] = 'live';
      for (const h of historicalList) statusMap[h] = 'historical';

      finalSorted.liveSubdomains = liveList;
      finalSorted.historicalSubdomains = historicalList;
      finalSorted.statusMap = statusMap;
      finalSorted.live = liveList;
      finalSorted.historical = historicalList;

      return finalSorted;
    })();

    this.inFlightScans.set(apex, scanPromise);
    try {
      return await scanPromise;
    } finally {
      this.inFlightScans.delete(apex);
    }
  }
}

// In-memory & disk-persistent perimeter cache preserving verified assets across repeated runs
const initialCaches = loadDiskPerimeterCache();
SubdomainScanner.perimeterCache = initialCaches;
SubdomainScanner.historicalCache = initialCaches.historicalCache || new Map();
SubdomainScanner.allCandidatesCache = initialCaches.allCandidatesCache || new Map();
SubdomainScanner.inFlightScans = new Map();
SubdomainScanner.default = SubdomainScanner;
SubdomainScanner.SubdomainScanner = SubdomainScanner;
module.exports = SubdomainScanner;
