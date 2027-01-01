'use client';

/**
 * Shared client-side legal document sanitization, merging, and browser-assisted
 * recovery helper used by the ingestion portal, studio console, and legal modal.
 */

export function getPrivacyDocCandidate(legalDocs) {
  if (!legalDocs || typeof legalDocs !== 'object') return null;
  return (
    legalDocs.privacyPolicy ||
    legalDocs.privacy ||
    legalDocs.privacy_policy ||
    null
  );
}

export function getTermsDocCandidate(legalDocs) {
  if (!legalDocs || typeof legalDocs !== 'object') return null;
  return (
    legalDocs.termsOfService ||
    legalDocs.termsOfUse ||
    legalDocs.terms ||
    legalDocs.termsAndConditions ||
    legalDocs.terms_of_service ||
    null
  );
}

export function isValidLiveLegalDoc(doc) {
  return Boolean(
    doc &&
      typeof doc.content === 'string' &&
      doc.content.trim().length > 80 &&
      doc.source !== 'statutory_compliance_engine' &&
      !doc.isFirewallResilient
  );
}

export function hasCompleteLiveLegalDocs(legalDocs) {
  const p = getPrivacyDocCandidate(legalDocs);
  const t = getTermsDocCandidate(legalDocs);
  return isValidLiveLegalDoc(p) && isValidLiveLegalDoc(t);
}

export function isWebTargetUrl(rawUrl) {
  if (!rawUrl) return false;
  const s = String(rawUrl).trim();
  const lower = s.toLowerCase();
  if (
    !s ||
    lower === 'bendlens' ||
    lower === 'bendlens platform' ||
    lower === 'this website'
  ) {
    return false;
  }
  if (
    s.includes(' ') ||
    s.includes('\\') ||
    /^[A-Za-z]:/.test(s) ||
    s.startsWith('/home/') ||
    s.startsWith('/Users/')
  ) {
    return false;
  }
  if (/^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?/i.test(s)) {
    return false;
  }
  return (
    s.startsWith('http://') ||
    s.startsWith('https://') ||
    /^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/.test(s)
  );
}

export function getCleanHostFromUrl(targetUrl) {
  if (!targetUrl) return 'BendLens Platform';
  const clean = String(targetUrl).trim();
  if (!clean.includes('.') || clean.includes(' ') || clean.toLowerCase() === 'bendlens') {
    return clean || 'BendLens Platform';
  }
  try {
    return new URL(clean.startsWith('http') ? clean : `https://${clean}`).hostname;
  } catch {
    return clean || 'BendLens Platform';
  }
}

export function safeHttpsUrl(u, targetUrl = '', cleanHost = '', activeTab = 'privacy') {
  if (!u) return null;
  let s = String(u).trim().replace(/^https?:\/\/(?:r\.jina\.ai|markdown\.new)\/(?=https?:\/\/)/i, '').replace(/\\+$/, '');
  s = s.replace(/(\.html?)\/+$/i, '$1');
  if (!s || s === '#' || s.startsWith('#') || s.startsWith('javascript:')) return null;
  if (s.startsWith('mailto:') || s.startsWith('tel:')) return s;
  if (s.includes('bendlens.local')) return activeTab === 'terms' ? '/terms' : '/privacy';

  if (s.startsWith('/')) {
    if (targetUrl && (targetUrl.startsWith('http://') || targetUrl.startsWith('https://'))) {
      try {
        const base = new URL(targetUrl);
        return `${base.origin}${s}`;
      } catch { }
    } else if (cleanHost && cleanHost.includes('.') && !cleanHost.includes('BendLens')) {
      return `https://${cleanHost}${s}`;
    }
    return s;
  }

  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('http://')) {
    if (s.includes('localhost') || s.includes('127.0.0.1')) return s;
    return s.replace(/^http:\/\//i, 'https://');
  }
  if (s.startsWith('https://')) return s;

  if (/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/.test(s)) {
    return `https://${s}`;
  }

  return null;
}

export function sanitizeLegalMarkdown(content, cleanHost = '', targetUrl = '', docUrl = '') {
  if (!content || typeof content !== 'string') return '';
  let text = content;

  text = text
    .replace(/^([^\r\n#*`>|][^\r\n]{1,140})\r?\n={3,}[ \t]*$/gm, '# $1')
    .replace(/^([^\r\n#*`>|][^\r\n]{1,140})\r?\n-{3,}[ \t]*$/gm, '## $1');

  if (text.includes('Markdown Content:')) {
    const isAmazonDoc = Boolean(
      (cleanHost && cleanHost.toLowerCase().includes('amazon')) ||
      (targetUrl && String(targetUrl).toLowerCase().includes('amazon')) ||
      (docUrl && docUrl.includes('amazon.')) ||
      (text.includes('Amazon.com') && text.includes('Privacy Notice'))
    );
    const mdIdx = text.indexOf('Markdown Content:');
    const afterPreamble = text.slice(mdIdx + 'Markdown Content:'.length).trim();
    const headingMatch = afterPreamble.match(/(?:^|\n)(#{1,3}\s+(?:[^\r\n]{0,40}?(?:Privacy|Terms|Conditions|Legal|Policy|Notice|Agreement|Data Protection|Disclaimer))[^\r\n]*)/i);
    if (!isAmazonDoc && headingMatch && headingMatch.index !== undefined && headingMatch.index < 12000) {
      text = afterPreamble.slice(headingMatch.index).trim();
    } else {
      text = afterPreamble;
    }
  }

  text = text.replace(
    /(Markdown Content:\s*\r?\n)---\r?\n[\s\S]*?\r?\n---\r?\n/,
    '$1'
  );
  text = text.replace(/^(?:Title|URL Source|Final URL|Markdown Content|Published Time):\s*[^\r\n]*\r?\n?/gm, '').trim();
  text = text.replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '');
  text = text.replace(/!\[[^\]]*Onetrust[^\]]*\]\([^)]+\)/gi, '');
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  text = text.replace(/\[([^\]]+)\]\(javascript:(?:\([^()\n]{0,40}\)|[^()\n]){0,120}\)/gi, '$1');
  text = text.replace(/\[\s*\]\([^)]*\)/g, '');
  text = text.replace(/^[ \t]*[-*•]?[ \t]*\[?\b(?:Confirm My Choices|Reject All|Allow All|Accept All Cookies|Save Preferences|Switch Label label)\b\]?[ \t]*$/gim, '');
  text = text.replace(/\[\s*Powered\s*by\s*Onetrust\s*\]\([^)]+\)/gi, '');
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

export function mergeLegalDocuments(prevDocs, nextDocs, force = false) {
  if (!prevDocs) return nextDocs || null;
  if (!nextDocs) return prevDocs;

  const pickDoc = (prevDoc, inDoc) => {
    const prevHas = Boolean(prevDoc?.content && prevDoc.content.length > 60);
    const inHas = Boolean(inDoc?.content && inDoc.content.length > 60);
    if (prevHas && !inHas) return prevDoc;
    if (!prevHas && inHas) return inDoc;
    if (!prevHas && !inHas) return prevDoc || inDoc || null;
    if (force && inHas) {
      const inFallback = inDoc.source === 'statutory_compliance_engine' || inDoc.isFirewallResilient;
      const prevFallback = prevDoc.source === 'statutory_compliance_engine' || prevDoc.isFirewallResilient;
      if (!inFallback || prevFallback) return inDoc;
    }
    const prevFallback = prevDoc.source === 'statutory_compliance_engine' || prevDoc.isFirewallResilient;
    const inFallback = inDoc.source === 'statutory_compliance_engine' || inDoc.isFirewallResilient;
    if (prevFallback && !inFallback) return inDoc;
    if (!prevFallback && inFallback) return prevDoc;
    return (inDoc.wordCount || 0) >= (prevDoc.wordCount || 0) ? inDoc : prevDoc;
  };

  const mergedP = pickDoc(getPrivacyDocCandidate(prevDocs), getPrivacyDocCandidate(nextDocs));
  const mergedT = pickDoc(getTermsDocCandidate(prevDocs), getTermsDocCandidate(nextDocs));
  const hasLiveMergedP = Boolean(mergedP && mergedP.source !== 'statutory_compliance_engine');
  const hasLiveMergedT = Boolean(mergedT && mergedT.source !== 'statutory_compliance_engine');

  const nextPrivacyStatus = hasLiveMergedP
    ? 'live'
    : (nextDocs.privacyRetrievalStatus || prevDocs.privacyRetrievalStatus || 'not_found');
  const nextTermsStatus = hasLiveMergedT
    ? 'live'
    : (nextDocs.termsRetrievalStatus || prevDocs.termsRetrievalStatus || 'not_found');

  const prevPolicies = Array.isArray(prevDocs.policies) ? prevDocs.policies : [];
  const nextPolicies = Array.isArray(nextDocs.policies) ? nextDocs.policies : [];
  const mergedPolicies = nextPolicies.length >= prevPolicies.length ? nextPolicies : prevPolicies;

  const prevHubs = Array.isArray(prevDocs.policyHubUrls) ? prevDocs.policyHubUrls : [];
  const nextHubs = Array.isArray(nextDocs.policyHubUrls) ? nextDocs.policyHubUrls : [];
  const mergedHubs = nextHubs.length >= prevHubs.length ? nextHubs : prevHubs;

  return {
    ...prevDocs,
    ...nextDocs,
    hasLegalDocuments: Boolean(mergedP || mergedT || mergedPolicies.length > 0),
    firewallBlocked: Boolean(
      nextPrivacyStatus === 'firewall_blocked' ||
      nextTermsStatus === 'firewall_blocked' ||
      ((!hasLiveMergedP || !hasLiveMergedT) && (nextDocs.firewallBlocked || prevDocs.firewallBlocked))
    ),
    privacyRetrievalStatus: nextPrivacyStatus,
    termsRetrievalStatus: nextTermsStatus,
    discoveredPrivacyUrl: nextDocs.discoveredPrivacyUrl || prevDocs.discoveredPrivacyUrl || null,
    discoveredTermsUrl: nextDocs.discoveredTermsUrl || prevDocs.discoveredTermsUrl || null,
    privacyPolicy: mergedP,
    termsOfService: mergedT,
    policies: mergedPolicies,
    policiesCount: mergedPolicies.length,
    policyHubUrls: mergedHubs,
    legalDiscoveryCompleted: Boolean(
      nextDocs.legalDiscoveryCompleted || prevDocs.legalDiscoveryCompleted || hasLiveMergedP || hasLiveMergedT
    ),
    timedOut: Boolean(!hasLiveMergedP && !hasLiveMergedT && (nextDocs.timedOut ?? prevDocs.timedOut))
  };
}

export function applyLegalDocumentsToAnalysis(analysisData, legalDocuments) {
  if (!analysisData || !legalDocuments) return analysisData;
  const compactLegal = {
    hasLegalDocuments: Boolean(legalDocuments.hasLegalDocuments),
    firewallBlocked: Boolean(legalDocuments.firewallBlocked),
    privacyRetrievalStatus: legalDocuments.privacyRetrievalStatus || undefined,
    termsRetrievalStatus: legalDocuments.termsRetrievalStatus || undefined,
    discoveredPrivacyUrl: legalDocuments.discoveredPrivacyUrl || null,
    discoveredTermsUrl: legalDocuments.discoveredTermsUrl || null,
    policiesCount: legalDocuments.policiesCount || legalDocuments.policies?.length || 0,
    policyHubUrls: legalDocuments.policyHubUrls || [],
    privacyPolicy: legalDocuments.privacyPolicy ? { ...legalDocuments.privacyPolicy, content: undefined } : null,
    termsOfService: legalDocuments.termsOfService ? { ...legalDocuments.termsOfService, content: undefined } : null,
    policies: Array.isArray(legalDocuments.policies)
      ? legalDocuments.policies.map(p => ({ ...p, content: null }))
      : []
  };

  const next = {
    ...analysisData,
    legalDocuments
  };
  if (analysisData.crawlerTelemetry) {
    next.crawlerTelemetry = {
      ...analysisData.crawlerTelemetry,
      legalDocuments
    };
  }
  if (analysisData.personas) {
    next.personas = { ...analysisData.personas };
    if (next.personas.developer) {
      next.personas.developer = { ...next.personas.developer, legalDocuments: compactLegal };
    }
    if (next.personas.manager) {
      next.personas.manager = { ...next.personas.manager, legalDocuments: compactLegal };
    }
    if (next.personas.business) {
      next.personas.business = { ...next.personas.business, legalDocuments: compactLegal };
    }
  }
  return next;
}

export async function tryBrowserLegalFallback(effectiveUrl, needPrivacy, needTerms, existingDocs = null, options = {}) {
  const cleanHost = getCleanHostFromUrl(effectiveUrl);
  const overallBudgetMs = options.timeoutMs || 14000;
  const deadlineMs = Date.now() + overallBudgetMs;

  const origins = (() => {
    try {
      const u = effectiveUrl.startsWith('http') ? effectiveUrl : `https://${effectiveUrl}`;
      const parsed = new URL(u);
      const list = [];
      const isIpOrLocal = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(parsed.hostname) || parsed.hostname.includes('localhost');
      if (!isIpOrLocal && !parsed.hostname.startsWith('www.')) {
        list.push(`${parsed.protocol}//www.${parsed.hostname}`);
      }
      list.push(parsed.origin);
      return list;
    } catch {
      return [];
    }
  })();
  if (origins.length === 0) return {};

  const parseJinaLegal = (rawText, docUrl, fallbackTitle, docType) => {
    if (!rawText || rawText.length < 400) return null;
    const lower = rawText.toLowerCase();
    if (
      lower.includes('warning: target url returned error 403') ||
      lower.includes('warning: target url returned error 404') ||
      lower.includes('warning: target url returned error 503') ||
      lower.includes('performing security verification') ||
      lower.includes('title: just a moment...') ||
      lower.includes('title: page not found') ||
      lower.includes('title: access denied') ||
      lower.includes('title: access restricted') ||
      lower.includes('we can’t find the page you’re looking for') ||
      lower.includes("we can't find the page you're looking for")
    ) {
      return null;
    }
    const titleMatch = rawText.match(/^Title:\s*([^\r\n]+)/im);
    const finalUrlMatch = rawText.match(/^Final URL:\s*(https?:\/\/[^\s\r\n]+)/im);
    const resolvedUrl = (finalUrlMatch?.[1] || docUrl).trim();
    const title = (titleMatch?.[1] || fallbackTitle).trim();
    const titleLower = title.toLowerCase();
    const cleaned = sanitizeLegalMarkdown(rawText, cleanHost, origins[0], resolvedUrl);
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length < 80) return null;

    const leadingHeading = (cleaned.match(/^\s*#{1,2}\s+([^\r\n]+)/m)?.[1] || '').toLowerCase();
    const candPath = (() => { try { return new URL(resolvedUrl).pathname.toLowerCase(); } catch { return ''; } })();
    if ((candPath === '/' || candPath === '') && !/\b(?:privacy|terms|condition|agreement|policy)\b/i.test(titleLower)) {
      return null;
    }

    const isOtherDoc = docType === 'privacy'
      ? (/\b(?:cookie\s+(?:policy|notice)|terms\s+of\s+(?:service|use)|terms\s+(?:and|&)\s+conditions)\b/i.test(titleLower) && !titleLower.includes('privacy') && !titleLower.includes('data protection'))
      : (/\b(?:privacy\s+(?:policy|notice|statement)|cookie\s+(?:policy|notice)|data\s+protection)\b/i.test(titleLower) && !/\b(?:terms|conditions|agreement|disclaimer)\b/i.test(titleLower));
    if (isOtherDoc) return null;

    const titleRelevant = docType === 'privacy'
      ? (titleLower.includes('privacy') || titleLower.includes('data protection') || leadingHeading.includes('privacy') || leadingHeading.includes('data protection'))
      : (/\b(?:terms|conditions?|user\s+agreement|agreement|disclaimer|acceptable\s+use|eula|carriage)\b/i.test(titleLower) || /\b(?:terms|conditions?|agreement|disclaimer)\b/i.test(leadingHeading));

    if (!titleRelevant) {
      const urlLegal = docType === 'privacy'
        ? /(?:privacy|data-protection|datenschutz)/i.test(candPath)
        : /(?:terms|condition|user-agreement|agreement|disclaimer|legal\/ssa)/i.test(candPath);
      if (!urlLegal || words.length < 300) return null;
      const bodyLower = cleaned.toLowerCase();
      const signals = docType === 'privacy'
        ? ['personal data', 'personal information', 'information we collect', 'data protection', 'cookies', 'third parties', 'privacy policy', 'privacy notice', 'data retention']
        : ['limitation of liability', 'intellectual property', 'governing law', 'dispute resolution', 'arbitration', 'termination', 'warranties', 'terms of use', 'terms of service', 'terms and conditions'];
      let matched = 0;
      for (const sig of signals) {
        if (bodyLower.includes(sig)) matched++;
        if (matched >= 3) break;
      }
      if (matched < 3) return null;
    }

    return {
      title,
      url: resolvedUrl,
      path: (() => { try { return new URL(resolvedUrl).pathname; } catch { return '/'; } })(),
      content: cleaned,
      wordCount: words.length,
      charCount: cleaned.length,
      readingTimeMinutes: Math.ceil(words.length / 220),
      excerpt: cleaned.slice(0, 320) + '...',
      keyClauses: [],
      source: 'browser_relay_live',
      isFirewallResilient: false,
      firewallStatus: 'Recovered via Browser Edge Relay'
    };
  };

  const parseHtmlFallbackLegal = (rawHtml, docUrl, fallbackTitle, docType) => {
    if (!rawHtml || rawHtml.length < 400 || typeof DOMParser === 'undefined') return null;
    const lower = rawHtml.toLowerCase();
    if (
      lower.includes('<title>access denied') ||
      lower.includes('<title>just a moment') ||
      lower.includes('<title>attention required') ||
      lower.includes('<title>404') ||
      lower.includes('performing security verification')
    ) {
      return null;
    }
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(rawHtml, 'text/html');
      const title = (doc.querySelector('title')?.textContent || fallbackTitle).trim();
      const titleLower = title.toLowerCase();
      const h1Text = (doc.querySelector('h1')?.textContent || '').trim().toLowerCase();
      const relevant = docType === 'privacy'
        ? (titleLower.includes('privacy') || titleLower.includes('data protection') || h1Text.includes('privacy') || h1Text.includes('data protection'))
        : (titleLower.includes('terms') || titleLower.includes('condition') || titleLower.includes('agreement') || titleLower.includes('disclaimer') || h1Text.includes('terms') || h1Text.includes('condition') || h1Text.includes('agreement'));
      if (!relevant) return null;
      doc.querySelectorAll('script, style, noscript, svg, iframe, nav, header, footer').forEach((el) => el.remove());
      const root = doc.querySelector('main, article') || doc.body;
      const lines = [];
      const walk = (node) => {
        if (!node) return;
        if (node.nodeType === Node.TEXT_NODE) {
          const t = (node.textContent || '').replace(/\s+/g, ' ').trim();
          if (t) lines.push(t);
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const tag = node.tagName.toLowerCase();
        if (/^h[1-6]$/.test(tag)) {
          const level = Math.min(3, Number(tag[1]) || 2);
          const hText = (node.textContent || '').replace(/\s+/g, ' ').trim();
          if (hText) lines.push(`\n${'#'.repeat(level)} ${hText}\n`);
          return;
        }
        if (tag === 'li') {
          const liText = (node.textContent || '').replace(/\s+/g, ' ').trim();
          if (liText) lines.push(`- ${liText}`);
          return;
        }
        if (tag === 'p' || tag === 'blockquote') {
          const pText = (node.textContent || '').replace(/\s+/g, ' ').trim();
          if (pText) lines.push(`\n${pText}\n`);
          return;
        }
        for (const child of node.childNodes) walk(child);
      };
      walk(root);
      const cleaned = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      const words = cleaned.split(/\s+/).filter(Boolean);
      if (words.length < 80) return null;
      return {
        title,
        url: docUrl,
        path: (() => { try { return new URL(docUrl).pathname; } catch { return '/'; } })(),
        content: cleaned,
        wordCount: words.length,
        charCount: cleaned.length,
        readingTimeMinutes: Math.ceil(words.length / 220),
        excerpt: cleaned.slice(0, 320) + '...',
        keyClauses: [],
        source: 'browser_relay_live',
        isFirewallResilient: false,
        firewallStatus: 'Recovered via Browser CORS Relay'
      };
    } catch {
      return null;
    }
  };

  const harvestMarkdownLinks = (text, baseUrl) => {
    if (!text || typeof text !== 'string') return;
    const mdRx = /\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)/gi;
    let m;
    while ((m = mdRx.exec(text)) !== null) {
      try {
        const cleanedRaw = String(m[2] || '').trim().replace(/\\+$/, '').replace(/(\.html?)\/+$/i, '$1');
        const abs = new URL(cleanedRaw, baseUrl).href;
        const uo = new URL(abs);
        const targetHostApex = origins[0].replace(/^https?:\/\/(?:www\.)?/i, '').split('/')[0].toLowerCase();
        if (!uo.hostname.toLowerCase().endsWith(targetHostApex)) continue;
        const pLower = uo.pathname.toLowerCase();
        const combined = `${m[1]} ${pLower}`.toLowerCase();
        const strictlyPriv = /(?:privacy|data-protection)/i.test(pLower) && !/(?:terms|condition|agreement|tos|legal\/ssa)/i.test(pLower);
        const strictlyTerms = /(?:terms|condition|user-agreement|agreement|disclaimer|tos)/i.test(pLower) && !/(?:privacy|data-protection)/i.test(pLower);
        if (!strictlyTerms && /(?:privacy|data-protection|datenschutz|confidentialit)/i.test(combined) && !/cookie-?settings|privacy-?prefs|ub-privacy/i.test(combined)) {
          if (!discoveredPrivacyCandidates.includes(abs)) discoveredPrivacyCandidates.push(abs);
        }
        if (!strictlyPriv && /(?:terms-of-use|terms-of-service|terms-and-conditions|terms|user-agreement|conditions-of-carriage|disclaimer)/i.test(combined) && !/loyalty|career|candidate/i.test(combined)) {
          if (!discoveredTermsCandidates.includes(abs)) discoveredTermsCandidates.push(abs);
        }
      } catch { }
    }
  };

  let browserRelayLimited = false;
  const probeUrlDirect = async (docUrl, fallbackTitle, docType) => {
    const cleanDocUrl = String(docUrl || '').trim().replace(/\\+$/, '').replace(/(\.html?)\/+$/i, '$1');
    if (!cleanDocUrl) return { status: 'error', doc: null };

    let jinaStatus = 'error';
    const tryJinaFetch = async (targetDocUrl) => {
      if (browserRelayLimited) return { status: 'rate_limited', doc: null };
      const rem = Math.max(1500, deadlineMs - Date.now());
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), Math.min(5000, rem));
      try {
        const r = await fetch(`https://r.jina.ai/${targetDocUrl}`, {
          headers: { 'Accept': 'text/plain, text/markdown' },
          signal: ctrl.signal
        });
        clearTimeout(t);
        if (!r.ok) {
          if (r.status === 429) browserRelayLimited = true;
          return { status: r.status === 429 ? 'rate_limited' : 'error', doc: null };
        }
        const text = await r.text();
        if (/title:\s*(?:access denied|access restricted|just a moment|attention required)/i.test(text) || /target url returned error 403/i.test(text)) {
          return { status: 'denied', doc: null };
        }
        const parsed = parseJinaLegal(text, targetDocUrl, fallbackTitle, docType);
        if (parsed) {
          harvestMarkdownLinks(text, parsed.url || targetDocUrl);
          return { status: 'ok', doc: parsed };
        }
        harvestMarkdownLinks(text, targetDocUrl);
        return { status: 'miss', doc: null };
      } catch {
        clearTimeout(t);
        return { status: 'error', doc: null };
      }
    };

    const primaryJina = await tryJinaFetch(cleanDocUrl);
    if (primaryJina.doc) return primaryJina;
    jinaStatus = primaryJina.status;

    if ((jinaStatus === 'denied' || jinaStatus === 'miss') && !browserRelayLimited && !cleanDocUrl.includes('?') && !/\.(?:html?|php|aspx?|jsp)$/i.test(cleanDocUrl) && Date.now() < deadlineMs - 1200) {
      const altSlashUrl = cleanDocUrl.endsWith('/') ? cleanDocUrl.replace(/\/+$/, '') : `${cleanDocUrl}/`;
      if (altSlashUrl !== cleanDocUrl && /^https?:\/\/[^/]+\/.+/i.test(altSlashUrl)) {
        const altJina = await tryJinaFetch(altSlashUrl);
        if (altJina.doc) return altJina;
        if (altJina.status === 'rate_limited') jinaStatus = 'rate_limited';
      }
    }

    // Direct browser CORS fetch (succeeds from residential user IPs when target/CDN exposes CORS headers)
    if (jinaStatus !== 'miss' && Date.now() < deadlineMs - 1000) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), Math.min(3000, Math.max(1000, deadlineMs - Date.now())));
        const r = await fetch(cleanDocUrl, { mode: 'cors', signal: ctrl.signal });
        clearTimeout(t);
        if (r.ok) {
          const html = await r.text();
          const parsedHtml = parseHtmlFallbackLegal(html, cleanDocUrl, fallbackTitle, docType);
          if (parsedHtml) return { status: 'ok', doc: parsedHtml };
        }
      } catch { }
    }

    // Public CORS HTML fallback when r.jina.ai was rate-limited, errored, or WAF-blocked
    if ((jinaStatus === 'rate_limited' || jinaStatus === 'error' || jinaStatus === 'denied') && Date.now() < deadlineMs - 1000) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), Math.min(4000, Math.max(1200, deadlineMs - Date.now())));
        const r = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(cleanDocUrl)}`, {
          signal: ctrl.signal
        });
        clearTimeout(t);
        if (r.ok) {
          const html = await r.text();
          const parsedHtml = parseHtmlFallbackLegal(html, cleanDocUrl, fallbackTitle, docType);
          if (parsedHtml) return { status: 'ok', doc: parsedHtml };
        }
      } catch { }
    }
    return { status: jinaStatus, doc: null };
  };

  const probeDoc = async (discoveredUrls, paths, fallbackTitle, docType) => {
    const uniqueDiscovered = Array.from(new Set(
      (discoveredUrls || []).filter(Boolean).map(u => String(u).trim().replace(/\\+$/, '').replace(/(\.html?)\/+$/i, '$1'))
    ));
    if (uniqueDiscovered.length > 0) {
      const discResults = await Promise.all(
        uniqueDiscovered.slice(0, 3).map(dUrl => probeUrlDirect(dUrl, fallbackTitle, docType))
      );
      const foundDisc = discResults.find(r => r?.doc);
      if (foundDisc) return foundDisc.doc;
    }

    for (const baseOrigin of origins) {
      let accessDeniedCount = 0;
      const candidates = paths
        .map(p => `${baseOrigin}${p}`)
        .filter(u => !uniqueDiscovered.includes(u));
      for (let i = 0; i < candidates.length; i += 3) {
        if (Date.now() > deadlineMs) break;
        const batch = candidates.slice(i, i + 3);
        const batchResults = await Promise.all(batch.map(u => probeUrlDirect(u, fallbackTitle, docType)));
        const found = batchResults.find(r => r?.doc);
        if (found) return found.doc;
        accessDeniedCount += batchResults.filter(r => r?.status === 'denied').length;
        if (accessDeniedCount >= 6) break;
      }
    }
    return null;
  };

  const knownPolicies = Array.isArray(existingDocs?.policies) ? existingDocs.policies : [];
  const discoveredPrivacyCandidates = [
    existingDocs?.discoveredPrivacyUrl,
    existingDocs?.privacyPolicy?.discoveredUrl,
    ...knownPolicies.filter(p => p?.docType === 'privacy' && p?.url).map(p => p.url)
  ].filter(Boolean);
  const discoveredTermsCandidates = [
    existingDocs?.discoveredTermsUrl,
    existingDocs?.termsOfService?.discoveredUrl,
    ...knownPolicies.filter(p => p?.docType === 'terms' && p?.url && !/loyalty|career|candidate/i.test(p.url)).map(p => p.url)
  ].filter(Boolean);

  if ((needPrivacy && discoveredPrivacyCandidates.length === 0) || (needTerms && discoveredTermsCandidates.length === 0)) {
    try {
      const homeCtrl = new AbortController();
      const homeTimer = setTimeout(() => homeCtrl.abort(), Math.min(3500, Math.max(1500, deadlineMs - Date.now())));
      const homeRes = await fetch(`https://r.jina.ai/${origins[0]}`, {
        headers: { 'Accept': 'text/plain, text/markdown' },
        signal: homeCtrl.signal
      });
      clearTimeout(homeTimer);
      if (homeRes.ok) {
        const homeText = await homeRes.text();
        const finalHomeMatch = homeText.match(/^Final URL:\s*(https?:\/\/[^\s\r\n]+)/im);
        const homeBase = finalHomeMatch?.[1]?.trim() || origins[0];
        const targetHostApex = origins[0].replace(/^https?:\/\/(?:www\.)?/i, '').split('/')[0].toLowerCase();
        const extraPrivacy = [];
        const extraTerms = [];
        const addHomeCandidate = (rawUrl, rawLabel) => {
          try {
            const cleanedRaw = String(rawUrl || '').trim().replace(/\\+$/, '').replace(/(\.html?)\/+$/i, '$1');
            const abs = new URL(cleanedRaw, homeBase).href;
            const uo = new URL(abs);
            const uHost = uo.hostname.toLowerCase();
            if (!uHost.endsWith(targetHostApex)) return;
            const combined = `${rawLabel} ${uo.pathname}`.toLowerCase();
            if (needPrivacy && /(?:privacy|data-protection|datenschutz|confidentialit)/i.test(combined) && !/cookie-?settings|privacy-?prefs/i.test(combined)) {
              extraPrivacy.push(abs);
            }
            if (needTerms && /(?:terms-of-use|terms-of-service|terms-and-conditions|terms|user-agreement|conditions-of-carriage|disclaimer)/i.test(combined) && !/loyalty|career|candidate/i.test(combined)) {
              extraTerms.push(abs);
            }
          } catch { }
        };
        const mdRx = /\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]+)\)/gi;
        let m;
        while ((m = mdRx.exec(homeText)) !== null) {
          addHomeCandidate(m[2], m[1]);
        }
        const hrefRx = /<a\b[^>]*?\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
        while ((m = hrefRx.exec(homeText)) !== null) {
          addHomeCandidate(m[1], m[2].replace(/<[^>]+>/g, ' '));
        }
        const rankBrowserUrl = (u, kind) => {
          const l = u.toLowerCase();
          let s = 0;
          if (kind === 'privacy') {
            if (l.includes('privacy-policy') || l.includes('privacy_policy')) s += 50;
            else if (l.endsWith('/privacy') || l.endsWith('/privacy/')) s += 40;
          } else {
            if (l.includes('terms-of-use') || l.includes('terms-of-service')) s += 60;
            else if (l.includes('terms-and-conditions') || l.includes('terms-conditions')) s += 55;
            else if (l.includes('conditions-of-carriage')) s += 20;
            else if (l.includes('disclaimer')) s += 10;
          }
          if (l.includes('/en-us/') || l.includes('/en-in/') || l.includes('/en/')) s += 10;
          return s;
        };
        extraPrivacy.sort((a, b) => rankBrowserUrl(b, 'privacy') - rankBrowserUrl(a, 'privacy'));
        extraTerms.sort((a, b) => rankBrowserUrl(b, 'terms') - rankBrowserUrl(a, 'terms'));
        discoveredPrivacyCandidates.push(...extraPrivacy);
        discoveredTermsCandidates.push(...extraTerms);
      }
    } catch { }
  }

  const [pDoc, tDoc] = await Promise.all([
    needPrivacy ? probeDoc(discoveredPrivacyCandidates, [
      '/privacy-policy',
      '/privacy',
      '/terms/privacy/',
      '/legal/privacy-policy',
      '/legal/privacy-notice',
      '/legal/privacy',
      '/privacy-notice',
      '/information/privacy.html',
      '/privacy-statement',
      '/privacy_policy',
      '/terms/privacy/?locale=en_US',
      '/us/english/information/privacy-policy/',
      '/en/legal/privacy-policy'
    ], `Privacy Policy - ${cleanHost}`, 'privacy') : null,
    needTerms ? probeDoc(discoveredTermsCandidates, [
      '/terms',
      '/terms-of-service',
      '/terms-of-use',
      '/terms/terms-of-use',
      '/terms-and-conditions/',
      '/legal/terms',
      '/legal/terms-of-service',
      '/legal/terms-and-conditions',
      '/legal/ssa',
      '/information/terms-and-conditions.html',
      '/legal/user-agreement/',
      '/terms/terms-of-use/?locale=en_US',
      '/us/english/information/terms-and-conditions/'
    ], `Terms of Service - ${cleanHost}`, 'terms') : null
  ]);
  let finalP = pDoc;
  let finalT = tDoc;
  if (needPrivacy && !finalP && discoveredPrivacyCandidates.length > 0 && Date.now() < deadlineMs - 800) {
    finalP = await probeDoc(discoveredPrivacyCandidates, [], `Privacy Policy - ${cleanHost}`, 'privacy');
  }
  if (needTerms && !finalT && discoveredTermsCandidates.length > 0 && Date.now() < deadlineMs - 800) {
    finalT = await probeDoc(discoveredTermsCandidates, [], `Terms of Service - ${cleanHost}`, 'terms');
  }
  return { privacyPolicy: finalP, termsOfService: finalT };
}

/**
 * Hydrates missing or statutory-fallback legal documents from /api/legal and/or
 * browser-side edge relays so results are immediately complete after crawl completion.
 */
export async function hydrateLegalDocumentsClient(targetUrl, existingDocs = null, options = {}) {
  if (!isWebTargetUrl(targetUrl)) {
    return { legalDocuments: existingDocs, upgraded: false, error: null };
  }

  const force = Boolean(options.force);
  let merged = existingDocs ? { ...existingDocs } : null;
  let errorMsg = null;
  let upgraded = false;

  const hasValidPNow = isValidLiveLegalDoc(getPrivacyDocCandidate(merged));
  const hasValidTNow = isValidLiveLegalDoc(getTermsDocCandidate(merged));
  const needInitialServerFetch =
    force ||
    (!options.skipServerApi && (!merged || merged.timedOut || !hasValidPNow || !hasValidTNow));

  if (needInitialServerFetch && !options.skipServerApi) {
    try {
      const apiCtrl = new AbortController();
      const apiTimer = setTimeout(() => apiCtrl.abort(), options.serverTimeoutMs || 32000);
      const skipQuery = (!force && hasValidPNow) ? '&skipPrivacy=1' : ((!force && hasValidTNow) ? '&skipTerms=1' : '');
      const res = await fetch(`/api/legal?url=${encodeURIComponent(targetUrl)}${skipQuery}`, { signal: apiCtrl.signal });
      clearTimeout(apiTimer);
      if (res.ok) {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          const data = await res.json();
          if (data.success && data.legalDocuments) {
            merged = mergeLegalDocuments(merged, data.legalDocuments, force);
            if (isValidLiveLegalDoc(getPrivacyDocCandidate(merged)) || isValidLiveLegalDoc(getTermsDocCandidate(merged))) {
              upgraded = true;
            }
          }
        }
      } else {
        errorMsg = `Legal API returned HTTP ${res.status}`;
      }
    } catch (err) {
      errorMsg = err?.message || 'Failed to fetch live legal documents';
    }
  }

  const needPrivacy = !isValidLiveLegalDoc(getPrivacyDocCandidate(merged));
  const needTerms = !isValidLiveLegalDoc(getTermsDocCandidate(merged));

  if (needPrivacy || needTerms) {
    try {
      const browserDocs = await tryBrowserLegalFallback(
        targetUrl,
        needPrivacy,
        needTerms,
        merged,
        { timeoutMs: options.browserTimeoutMs || 12000 }
      );
      if (browserDocs.privacyPolicy || browserDocs.termsOfService) {
        errorMsg = null;
        merged = mergeLegalDocuments(merged, {
          privacyPolicy: browserDocs.privacyPolicy || undefined,
          termsOfService: browserDocs.termsOfService || undefined,
          legalDiscoveryCompleted: true
        }, force);
        upgraded = true;
      }
    } catch { }
  }

  return {
    legalDocuments: merged,
    upgraded,
    error: errorMsg
  };
}
