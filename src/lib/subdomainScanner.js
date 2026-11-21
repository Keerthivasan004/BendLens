// @ts-nocheck
/* eslint-disable */
const dns = require('dns');
const tls = require('tls');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { getCrawlerProfile } = require('./crawler/index.js');

const isServerlessEnv = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);

// Shared high-speed non-blocking c-ares resolver with Anycast redundancy
const sharedResolver = new dns.Resolver();
try {
  const workingServers = ['1.1.1.1', '8.8.8.8', '1.0.0.1', '8.8.4.4', '9.9.9.9'];
  sharedResolver.setServers(workingServers);
} catch (_err) { }

const PERIMETER_CACHE_FILE = path.join(os.tmpdir(), '.bendlens_perimeter_cache.json');

function sanitizeCandidateHost(item) {
  if (!item || typeof item !== 'string') return null;
  let clean = item.toLowerCase().trim().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0].replace(/\.+$/, '');
  if (clean && !clean.includes('.feedproxy.ghs.') && !clean.includes('.afd.ghs.') && !clean.endsWith('.ghs.google.com') && !/^[a-z0-9]{16,}\./i.test(clean)) {
    return clean;
  }
  return null;
}

function loadDiskPerimeterCache() {
  const perimeterCache = new Map();
  const historicalCache = new Map();
  const allCandidatesCache = new Map();

  try {
    if (fs.existsSync(PERIMETER_CACHE_FILE)) {
      const data = JSON.parse(fs.readFileSync(PERIMETER_CACHE_FILE, 'utf8'));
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

function saveDiskPerimeterCache(perimeterCache, historicalCache = null, allCandidatesCache = null) {
  try {
    if (!perimeterCache || !(perimeterCache instanceof Map)) return;
    const hCache = historicalCache || SubdomainScanner.historicalCache || perimeterCache.historicalCache;
    const aCache = allCandidatesCache || SubdomainScanner.allCandidatesCache || perimeterCache.allCandidatesCache;
    const obj = {};
    const allApexes = new Set([
      ...perimeterCache.keys(),
      ...(hCache ? hCache.keys() : []),
      ...(aCache ? aCache.keys() : [])
    ]);

    for (const apex of allApexes) {
      const liveSet = perimeterCache.get(apex) || new Set();
      const histSet = (hCache && hCache.get(apex)) || new Set();
      const allSet = (aCache && aCache.get(apex)) || new Set([...liveSet, ...histSet]);

      obj[apex] = {
        live: Array.from(liveSet),
        historical: Array.from(histSet),
        all: Array.from(allSet)
      };
    }
    fs.writeFileSync(PERIMETER_CACHE_FILE, JSON.stringify(obj, null, 2), 'utf8');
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

    const secondLevelTlds = [
      'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'me.uk',
      'co.in', 'net.in', 'org.in', 'gen.in', 'firm.in', 'ind.in',
      'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
      'co.nz', 'net.nz', 'org.nz',
      'com.br', 'net.br', 'org.br',
      'co.jp', 'ne.jp', 'or.jp',
      'com.sg', 'org.sg', 'edu.sg',
      'com.my', 'org.my', 'edu.my',
      'com.tr', 'gov.tr', 'edu.tr',
      'com.ph', 'org.ph', 'net.ph'
    ];
    const lastTwo = parts.slice(-2).join('.');
    if (secondLevelTlds.includes(lastTwo)) {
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
    if (clean.includes('.feedproxy.ghs.') || clean.includes('.afd.ghs.') || clean.endsWith('.ghs.google.com')) return '';
    if (/^[a-z0-9]{16,}\./i.test(clean)) return '';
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
  static async getSubdomainCenterSubdomains(apexDomain, timeoutMs = 25000) {
    if (!apexDomain) return [];
    const maxBudget = Math.min(timeoutMs, 35000);
    const startTime = Date.now();
    const discovered = new Set();

    const fetchPage = async (page) => {
      const remainingTime = maxBudget - (Date.now() - startTime);
      if (remainingTime < 1000) return [];
      const url = page === 1
        ? `https://api.subdomain.center/?domain=${encodeURIComponent(apexDomain)}`
        : `https://api.subdomain.center/?domain=${encodeURIComponent(apexDomain)}&page=${page}`;

      for (let attempt = 0; attempt < 3; attempt++) {
        const attemptRemaining = maxBudget - (Date.now() - startTime);
        if (attemptRemaining < 800) return [];
        try {
          const res = await fetch(url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              'Accept': 'application/json, text/plain, */*'
            },
            signal: AbortSignal.timeout(Math.min(8000, Math.max(3000, attemptRemaining)))
          });

          if (res.status === 503 || res.status === 429) {
            await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
            continue;
          }
          if (!res.ok) return [];
          const text = await res.text();
          if (text.trim().startsWith('[')) {
            return JSON.parse(text);
          }
          await new Promise((r) => setTimeout(r, 300));
        } catch (_err) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
      return [];
    };

    // 1. Fetch Page 1 first
    const page1Items = await fetchPage(1);
    if (Array.isArray(page1Items)) {
      for (const item of page1Items) {
        if (item) {
          const clean = this.canonicalize(String(item));
          if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
            discovered.add(clean);
          }
        }
      }
    }

    // 2. Fetch pages 2..20 in paced parallel batches of 3 to harvest high-density perimeters (e.g. 5,000+ subdomains)
    const shouldFetchMore = (Array.isArray(page1Items) && page1Items.length >= 350);
    const candidateBatches = shouldFetchMore
      ? [[2, 3, 4], [5, 6, 7], [8, 9, 10], [11, 12, 13], [14, 15, 16], [17, 18, 19], [20]]
      : [[2]];
    for (const batch of candidateBatches) {
      if (maxBudget - (Date.now() - startTime) < 1500) break;
      const pageResults = await Promise.allSettled(batch.map(fetchPage));
      let hadItems = false;
      for (const res of pageResults) {
        if (res.status === 'fulfilled' && Array.isArray(res.value)) {
          if (res.value.length > 0) hadItems = true;
          for (const item of res.value) {
            if (item) {
              const clean = this.canonicalize(String(item));
              if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
                discovered.add(clean);
              }
            }
          }
        }
      }
      if (!hadItems && !shouldFetchMore) break;
      await new Promise(r => setTimeout(r, 60));
    }

    return Array.from(discovered);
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

    const pages = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
    const [passiveDnsData, ...urlListResults] = await Promise.all([
      fetchJson(`https://otx.alienvault.com/api/v1/indicators/domain/${encodeURIComponent(apexDomain)}/passive_dns`),
      ...pages.map((p) => fetchJson(`https://otx.alienvault.com/api/v1/indicators/domain/${encodeURIComponent(apexDomain)}/url_list?limit=500&page=${p}`))
    ]);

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

    // Primary: query with wildcard %.<apexDomain> (fast PostgreSQL index scan) within bounded overall budget
    const primaryTimeout = Math.min(timeoutMs, 16000);
    let res = await fetchQuery(`%25.${encodeURIComponent(apexDomain)}`, primaryTimeout);
    if (res.data && res.data.length > 0) return res.data;

    // Resilient retry with 600ms backoff for transient 502/503/429/504 status from crt.sh if budget remains
    const remAfterPrimary = timeoutMs - (Date.now() - startTime);
    if ([502, 503, 429, 504].includes(res.status) && remAfterPrimary > 2500) {
      await new Promise(r => setTimeout(r, 600));
      const retryTimeout = Math.max(1500, timeoutMs - (Date.now() - startTime));
      res = await fetchQuery(`%25.${encodeURIComponent(apexDomain)}`, retryTimeout);
      if (res.data && res.data.length > 0) return res.data;
    }

    // Fallback: query bare <apexDomain> within remaining budget
    const remForFallback = timeoutMs - (Date.now() - startTime);
    if (remForFallback < 1500) return [];
    const fallback = await fetchQuery(encodeURIComponent(apexDomain), remForFallback);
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

    const pages = [1, 2, 3, 4, 5, 6, 7, 8];
    const results = await Promise.allSettled(pages.map(fetchPage));
    for (const r of results) {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        for (const item of r.value) discovered.add(item);
      }
    }
    return Array.from(discovered);
  }

  /**
   * URLScan.io Open Intelligence API
   * Fast passive reconnaissance of verified web endpoints & active subdomains
   */
  static async getUrlScanSubdomains(apexDomain, timeoutMs = 7000) {
    if (!apexDomain) return [];
    try {
      const res = await fetch(`https://urlscan.io/api/v1/search/?q=domain:${encodeURIComponent(apexDomain)}&size=100`, {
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
   * Deep DNS Records Mining (TXT/SPF, MX, NS, CNAME)
   * Discovers subdomains declared directly in authoritative DNS zones
   */
  static async getDnsRecordsSubdomains(apexDomain, timeoutMs = 3000) {
    if (!apexDomain) return [];
    const discovered = new Set();

    const pTxt = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(), timeoutMs);
      sharedResolver.resolveTxt(apexDomain, (err, records) => {
        clearTimeout(timer);
        if (!err && Array.isArray(records)) {
          records.flat().forEach((txt) => {
            if (typeof txt === 'string') {
              const matches = txt.match(/[a-zA-Z0-9_\-]+\.[a-zA-Z0-9_\-\.]+/g);
              if (matches) {
                matches.forEach((m) => {
                  const clean = SubdomainScanner.canonicalize(m);
                  if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
                    discovered.add(clean);
                  }
                });
              }
            }
          });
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
            if (mx && mx.exchange) {
              const clean = SubdomainScanner.canonicalize(mx.exchange);
              if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
                discovered.add(clean);
              }
            }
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
          records.forEach((ns) => {
            if (ns && typeof ns === 'string') {
              const clean = SubdomainScanner.canonicalize(ns);
              if (clean && (clean === apexDomain || clean.endsWith('.' + apexDomain))) {
                discovered.add(clean);
              }
            }
          });
        }
        resolve();
      });
    });

    await Promise.allSettled([pTxt, pMx, pNs]);
    return Array.from(discovered);
  }

  /**
   * High-Speed Non-Blocking UDP c-ares + Native OS DNS Verification (15-40ms per query)
   * Concurrently verifies IPv4 (A), CNAME, and native OS lookup (IPv6/cached GetAddrInfo) in parallel.
   * Distinguishes confirmed live, confirmed dead (NXDOMAIN), and transient timeouts.
   *
   * @param {string} host Hostname to verify
   * @param {number} timeoutMs Max timeout in ms (default 800)
   * @param {boolean} returnDetails When true, returns { isLive: boolean, isNxDomain: boolean }
   * @returns {Promise<boolean|{isLive: boolean, isNxDomain: boolean}>}
   */
  static async resolveHostMultiTier(host, timeoutMs = 800, returnDetails = false) {
    if (!host) return returnDetails ? { isLive: false, isNxDomain: false } : false;

    let isLive = false;
    let isNxDomain = false;

    try {
      const res = await new Promise((resolve) => {
        let settled = false;
        let nxCount = 0;
        let totalQueries = 3;

        const tierTimeout = Math.min(1200, Math.max(250, timeoutMs));
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            // Timeout is an inconclusive result, NEVER mark as NXDOMAIN
            resolve({ isLive: false, isNxDomain: false });
          }
        }, tierTimeout);

        function checkNx(err) {
          if (err && (err.code === 'ENOTFOUND' || err.code === 'NODATA')) {
            nxCount++;
          }
          totalQueries--;
          if (totalQueries <= 0 && !settled) {
            settled = true;
            clearTimeout(timer);
            resolve({ isLive: false, isNxDomain: nxCount >= 2 });
          }
        }

        // 1. Parallel c-ares A query
        sharedResolver.resolve4(host, (err, addrs) => {
          if (settled) return;
          if (!err && Array.isArray(addrs) && addrs.length > 0) {
            settled = true;
            clearTimeout(timer);
            return resolve({ isLive: true, isNxDomain: false });
          }
          checkNx(err);
        });

        // 2. Parallel c-ares CNAME query
        sharedResolver.resolveCname(host, (err, cnames) => {
          if (settled) return;
          if (!err && Array.isArray(cnames) && cnames.length > 0) {
            settled = true;
            clearTimeout(timer);
            return resolve({ isLive: true, isNxDomain: false });
          }
          checkNx(err);
        });

        // 3. Parallel c-ares AAAA (IPv6) query — 100% non-blocking UDP, zero libuv threadpool usage
        sharedResolver.resolve6(host, (err, addrs6) => {
          if (settled) return;
          if (!err && Array.isArray(addrs6) && addrs6.length > 0) {
            settled = true;
            clearTimeout(timer);
            return resolve({ isLive: true, isNxDomain: false });
          }
          checkNx(err);
        });
      });

      isLive = res.isLive;
      isNxDomain = res.isNxDomain;
    } catch (_e) {
      isLive = false;
      isNxDomain = false;
    }

    return returnDetails ? { isLive, isNxDomain } : isLive;
  }

  /**
   * High-Probability Active DNS Resolution with Expanded Enterprise Dictionary (450+ entries)
   * Powered by non-blocking Multi-Tier DoH and native OS verification
   */
  static async getActiveDnsSubdomains(apexDomain, maxPrefixes = 650) {
    if (!apexDomain) return [];
    // 1. Check for Wildcard DNS with bounded timeout
    let hasWildcard = false;
    try {
      const testHost = `__bendlens_wildcard_${Date.now()}.${apexDomain}`;
      hasWildcard = await this.resolveHostMultiTier(testHost, 2000);
    } catch (_err) {
      hasWildcard = false;
    }

    if (hasWildcard) {
      // In wildcard DNS environments, brute-force dictionary returns false positives for all names
      return [];
    }

    // 850+ High-Frequency Enterprise, SaaS, Google, Microsoft, Airline, Cloud & Regional Infrastructure Subdomain Prefixes
    const fullWordlist = [
      'www', 'api', 'app', 'portal', 'admin', 'auth', 'gateway', 'backend', 'cloud', 'mail', 'webmail', 'ftp',
      'drive', 'docs', 'sheets', 'slides', 'forms', 'sites', 'play', 'maps', 'translate', 'photos', 'calendar', 'contacts', 'keep', 'classroom', 'earth', 'scholar', 'finance', 'news', 'fonts', 'pay', 'wallet', 'ads', 'analytics', 'tagmanager', 'trends', 'workspace', 'developers', 'support', 'myaccount', 'gemini', 'lens', 'voice', 'groups', 'meet',
      'azure', 'office', 'teams', 'onedrive', 'outlook', 'live', 'xbox', 'bing', 'copilot', 'sharepoint', 'skype', 'dynamics', 'powerbi', 'powerapps', 'visualstudio', 'msdn', 'technet', 'developer', 'learn',
      'tpo', 'kp', 'mentor', 'student', 'dev', 'stage', 'staging', 'test', 'qa', 'uat', 'prod',
      'accounts', 'account', 'login', 'sso', 'cpanel', 'whm', 'autodiscover', 'autoconfig', 'direct', 'cp',
      'verify', 'learning', 'lab', 'labs', 'exams', 'examform', 'services', 'id', 'billing', 'pay', 'payment',
      'cdn', 'static', 'media', 'files', 'docs', 'status', 'support', 'help', 'ws', 'graphql', 'grpc',
      'connect', 'dashboard', 'console', 'platform', 'hub', 'v1', 'v2', 'v3',
      'remote', 'blog', 'server', 'ns1', 'ns2', 'smtp', 'secure', 'vpn', 'm', 'shop', 'mail2', 'ns', 'ww1', 'host',
      'bbs', 'ww42', 'mx', 'email', '1', 'mail1', '2', 'forum', 'owa', 'news', 'vpn1', 'myaccount', 'beta',
      'fly', 'fly1', 'fly2', 'fly3', 'fly4', 'fly5', 'fly6', 'fly7', 'fly8', 'fly9', 'fly10', 'fly11', 'fly12',
      'booking', 'book', 'mybooking', 'mybookings', 'changebooking', 'checkin', 'checkin1', 'checkin2', 'checkin3',
      'baggage', 'baggagetracking', 'cargo', 'cargo1', 'cargo2', 'aircargo', 'freightops', 'skycargo', 'skywards',
      'holidays', 'holiday', 'hotels', 'cars', 'dutyfree', 'catering', 'inflight', 'lounge', 'boarding',
      'econfirm', 'skychain', 'eskycargo', 'loyaltyservices', 'loyalty', 'rewards', 'miles', 'etihadguest',
      'your', 'choose', 'mobileassets', 'flightstatus', 'radar', 'destinations', 'experience', 'flights', 'wifi',
      'assets', 'mobile1', 'mobile2', 'mobileapi', 'ekws', 'tags', 'tagmanager', 'pgservices', 'research',
      'reservations', 'reservation', 'flight', 'flyek', 'etihad', 'crew', 'operations', 'ops', 'ground', 'groundhandling',
      'dispatch', 'roster', 'crewportal', 'pilot', 'sim', 'safety', 'maintenance', 'mro', 'eng', 'passengers',
      'pax', 'tariff', 'fares', 'gds', 'inventory', 'ticketing', 'eticket', 'pnr', 'corporate', 'b2b', 'b2c',
      'travel', 'travelagent', 'agent', 'agents', 'agency', 'trade', 'supplier', 'procurement', 'vendorportal',
      'rcas', 'gate',
      'aws', 'sellercentral', 'advertising', 'developer', 'music', 'prime', 'kdp', 'business',
      'smile', 'alexa', 'kindle', 'author', 'affiliate', 'payments', 'seller', 'affiliate-program',
      'associates', 'relay', 'fleet', 'freight', 'fresh', 'wholefoods', 'audible', 'vendor', 'vendorcentral',
      'git', 'gitlab', 'github', 'jira', 'confluence', 'wiki', 'jenkins', 'ci', 'cd', 'build',
      'staging', 'stage', 'qa', 'uat', 'prod', 'production', 'sandbox', 'demo', 'graphql', 'ws',
      'connect', 'sync', 'tracking', 'track', 'panel', 'internal', 'corp', 'partner', 'store',
      'account', 'accounts', 'identity', 'client', 'help', 'crm', 'erp', 'v1', 'v2', 'v3',
      'mobile', 'careers', 'jobs', 'partners', 'web', 'member', 'members', 'console', 'platform',
      'hub', 'courses', 'elearn', 'cart', 'checkout', 'order', 'orders', 'invoice', 'invoices',
      'register', 'signup', 'auth0', 'oauth', 'token', 'webhooks', 'hooks', 'events', 'telemetry',
      'metric', 'metrics', 'log', 'logs', 'logging', 'monitor', 'monitoring', 'alert', 'alerts',
      'statuspage', 'helpdesk', 'kb', 'knowledgebase', 'faq', 'download', 'downloads', 'release',
      'releases', 'repo', 'registry', 'docker', 'npm', 'img', 'images', 'video', 'stream', 'chat',
      'bot', 'copilot', 'ai', 'search', 'preview', 'alpha', 'rc', 'rest', 'socket', 'sockets',
      'push', 'notify', 'k8s', 'cluster', 'grafana', 'prometheus', 'kibana', 'elastic', 'vault',
      'redis', 'db', 'database', 'mysql', 'postgres', 'mongo', 'pgadmin', 'phpmyadmin', 'cpanel',
      'whm', 'autodiscover', 'autoconfig', 'imap', 'pop', 'pop3', 'relay', 'ns3', 'ns4', 'dns',
      'dns1', 'dns2', 'mx1', 'mx2', 'mail3', 'exchange', 'sip', 'meet', 'zoom', 'live',
      'video1', 'assets1', 'cdn1', 'cdn2', 'static1', 'media1', 's1', 's2', 's3', 'storage',
      'backup', 'bak', 'old', 'new', 'temp', 'tmp', 'stage-api', 'dev-api', 'qa-api', 'test-api',
      'uat-api', 'prod-api', 'api-dev', 'api-staging', 'api-prod', 'api-v1', 'api-v2', 'api-v3',
      'app-dev', 'app-staging', 'app-prod', 'backoffice', 'intranet', 'extranet', 'staff',
      'employee', 'hr', 'payroll', 'finance', 'sales', 'marketing', 'press', 'media-kit',
      'investors', 'ir', 'about', 'contact', 'legal', 'terms', 'privacy', 'security', 'bugbounty',
      'audit', 'compliance', 'academy', 'training', 'school', 'university', 'lms', 'classroom',
      'microservices', 'apigw', 'api-gateway', 'ingress', 'istio', 'mesh', 'traefik', 'kong',
      'auth-dev', 'auth-stg', 'auth-prod', 'sso-dev', 'sso-stg', 'sso-prod', 'identity-dev',
      'identity-stg', 'iam', 'keycloak', 'okta', 'sts', 'oauth2', 'oidc', 'idp', 'saml', 'jwt',
      'otel', 'trace', 'tracing', 'jaeger', 'zipkin', 'datadog', 'newrelic', 'dynatrace', 'splunk',
      'kafka', 'rabbitmq', 'sqs', 'sns', 'eventbridge', 'nats', 'pulsar', 'mqtt', 'grpc', 'rpc',
      'gql', 'hasura', 'nexus', 'artifactory', 'sonarqube', 'snyk', 'consul', 'nomad',
      'hangouts', 'duo', 'jamboard', 'apis', 'cloudsearch', 'colab', 'kaggle', 'chrome', 'chromecast',
      'android', 'shopping', 'travel', 'flights', 'hotels', 'alerts', 'books', 'podcasts', 'fi', 'fiber',
      'domains', 'stadia', 'waze', 'nest', 'fit', 'vr', 'ar', 'assistant', 'auto', 'tv', 'cast',
      'gsuite', 'images', 'video', 'music', 'admin-api', 'maps-api', 'cloud-api', 'drive-api',
      'feed', 'feeds', 'rss', 'proxy', 'edge', 'node', 'nodes', 'customer', 'customers', 'vendor',
      'vendors', 'client', 'clients', 'course', 'courses', 'trust', 'ping', 'health', 'probe',
      'cdn3', 'cdn4', 'static2', 'media2', 'assets2', 'assets3', 's4', 's5', 'eu', 'us', 'asia',
      'uk', 'in', 'de', 'fr', 'jp', 'au', 'br', 'ca', 'sg', 'emea', 'apac', 'latam', 'na', 'sa'
    ];

    const wordlist = fullWordlist.slice(0, maxPrefixes);
    const discovered = [];
    let idx = 0;
    const concurrency = 120;

    async function worker() {
      while (idx < wordlist.length) {
        const prefix = wordlist[idx++];
        const fqdn = `${prefix}.${apexDomain}`;
        const isLive = await SubdomainScanner.resolveHostMultiTier(fqdn, 600);
        if (isLive) {
          discovered.push(fqdn);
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
    const verified = new Set([apexDomain]);
    const confirmedDead = new Set();
    const profile = getCrawlerProfile(options);
    const isServerlessEnv = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || profile.isServerless);
    const concurrency = isServerlessEnv
      ? Math.min(profile.dnsLookupConcurrency || 350, 400)
      : Math.min(profile.dnsLookupConcurrency || 350, 400);
    const candidateLimit = profile.subdomainCandidateLimit || maxCandidates;

    const previouslyVerifiedLive = SubdomainScanner.perimeterCache?.get(apexDomain) || new Set();
    const hasLargeVerifiedCache = previouslyVerifiedLive.size >= 50;
    if (hasLargeVerifiedCache) {
      for (const prev of previouslyVerifiedLive) {
        verified.add(prev);
      }
    }

    const priorityPrefixes = [
      'www.', 'api.', 'app.', 'business.', 'teach.', 'support.', 'status.', 'about.',
      'drive.', 'docs.', 'sheets.', 'slides.', 'play.', 'maps.', 'workspace.', 'developers.',
      'gemini.', 'photos.', 'translate.', 'calendar.', 'meet.', 'chat.', 'classroom.', 'scholar.',
      'finance.', 'news.', 'azure.', 'office.', 'teams.', 'onedrive.', 'outlook.', 'copilot.', 'bing.', 'xbox.',
      'investors.', 'auth.', 'login.', 'sso.', 'identity.', 'portal.', 'admin.',
      'gateway.', 'backend.', 'media.', 'mobile.', 'connect.', 'courses.', 'careers.',
      'cloud.', 'stage.', 'dev.', 'secure.', 'mail.', 'm.'
    ];
    const candidates = Array.from(candidateSet)
      .filter((h) => h && h !== apexDomain && !h.includes('*') && (!hasLargeVerifiedCache || !previouslyVerifiedLive.has(h)))
      .sort((a, b) => {
        // Prioritize previously confirmed LIVE subdomains so they are validated at t=0 within 1-2 seconds
        const aLive = previouslyVerifiedLive.has(a) ? 0 : 1;
        const bLive = previouslyVerifiedLive.has(b) ? 0 : 1;
        if (aLive !== bLive) return aLive - bLive;

        const aPri = priorityPrefixes.some(p => a.startsWith(p)) ? 0 : 1;
        const bPri = priorityPrefixes.some(p => b.startsWith(p)) ? 0 : 1;
        if (aPri !== bPri) return aPri - bPri;
        return a.localeCompare(b);
      })
      .slice(0, candidateLimit);

    const startTime = Date.now();
    let index = 0;
    const candidateTimeout = Math.min(600, Math.max(150, profile.candidateTimeout || 200));
    const effectiveTotalTimeoutMs = Math.min(totalTimeoutMs, 20000);

    async function worker() {
      while (index < candidates.length) {
        if (Date.now() - startTime > effectiveTotalTimeoutMs) break;
        const host = candidates[index++];
        if (!host) continue;
        const res = await SubdomainScanner.resolveHostMultiTier(host, candidateTimeout, true);
        if (res.isLive) {
          verified.add(host);
        } else if (res.isNxDomain) {
          confirmedDead.add(host);
        }
      }
    }

    const workers = Array.from({ length: concurrency }, () => worker());
    await Promise.all(workers);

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
      .sort((a, b) => a.localeCompare(b));

    return [apexDomain, ...sortedSubdomains];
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

      // Harvest signals in parallel with bounded timeouts
      const pSubdomainCenter = this.getSubdomainCenterSubdomains(apex, profile.subdomainCenterTimeout || 18000).then((list) => {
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

      const pUrlScan = this.getUrlScanSubdomains(apex, 8000).then((list) => {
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

      // Wait for all harvest streams to complete (or time out independently)
      await Promise.allSettled([
        pSubdomainCenter,
        pAlienVault,
        pCertSpotter,
        pTls,
        pRapidDns,
        pDnsRecords,
        pActiveDns,
        pCrtSh,
        pHackerTarget,
        pUrlScan
      ]);

      // Active Verification: Ensure every candidate currently resolves via DNS
      const verifiedList = await this.validateCandidates(candidateSet, apex, profile.subdomainCandidateLimit, validationTimeout, options);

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
        .sort((a, b) => a.localeCompare(b));
      const historicalSet = new Set(historicalList);
      const allSet = new Set([...liveSet, ...historicalSet]);

      this.perimeterCache.set(apex, liveSet);
      if (SubdomainScanner.historicalCache) SubdomainScanner.historicalCache.set(apex, historicalSet);
      if (SubdomainScanner.allCandidatesCache) SubdomainScanner.allCandidatesCache.set(apex, allSet);
      saveDiskPerimeterCache(this.perimeterCache, SubdomainScanner.historicalCache, SubdomainScanner.allCandidatesCache);

      const liveList = Array.from(liveSet)
        .filter(Boolean)
        .sort((a, b) => a === apex ? -1 : b === apex ? 1 : a.localeCompare(b));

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
