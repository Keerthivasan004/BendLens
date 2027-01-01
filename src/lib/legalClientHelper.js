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
  const s = String(u).trim();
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
  const overallBudgetMs = options.timeoutMs || 10000;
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
    const title = (titleMatch?.[1] || fallbackTitle).trim();
    const titleLower = title.toLowerCase();
    const relevant = docType === 'privacy'
      ? (titleLower.includes('privacy') || titleLower.includes('data protection') || lower.includes('personal data'))
      : (titleLower.includes('terms') || titleLower.includes('condition') || titleLower.includes('agreement') || lower.includes('governing law'));
    if (!relevant) return null;
    const cleaned = sanitizeLegalMarkdown(rawText, cleanHost, origins[0], docUrl);
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length < 80) return null;
    const resolvedUrl = (finalUrlMatch?.[1] || docUrl).trim();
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
      const relevant = docType === 'privacy'
        ? (titleLower.includes('privacy') || titleLower.includes('data protection'))
        : (titleLower.includes('terms') || titleLower.includes('condition') || titleLower.includes('agreement'));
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

  const probeUrlDirect = async (docUrl, fallbackTitle, docType) => {
    let jinaStatus = 'error';
    const rem = Math.max(1500, deadlineMs - Date.now());
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), Math.min(5500, rem));
      const r = await fetch(`https://r.jina.ai/${docUrl}`, {
        headers: { 'Accept': 'text/plain, text/markdown' },
        signal: ctrl.signal
      });
      clearTimeout(t);
      if (!r.ok) {
        jinaStatus = r.status === 429 ? 'rate_limited' : 'error';
      } else {
        const text = await r.text();
        if (/title:\s*(?:access denied|access restricted|just a moment|attention required)/i.test(text) || /target url returned error 403/i.test(text)) {
          return { status: 'denied', doc: null };
        }
        const parsed = parseJinaLegal(text, docUrl, fallbackTitle, docType);
        if (parsed) return { status: 'ok', doc: parsed };
        jinaStatus = 'miss';
      }
    } catch {
      jinaStatus = 'error';
    }

    if ((jinaStatus === 'rate_limited' || jinaStatus === 'error') && Date.now() < deadlineMs - 1000) {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), Math.min(4000, Math.max(1200, deadlineMs - Date.now())));
        const r = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(docUrl)}`, {
          signal: ctrl.signal
        });
        clearTimeout(t);
        if (r.ok) {
          const html = await r.text();
          const parsedHtml = parseHtmlFallbackLegal(html, docUrl, fallbackTitle, docType);
          if (parsedHtml) return { status: 'ok', doc: parsedHtml };
        }
      } catch { }
    }
    return { status: jinaStatus, doc: null };
  };

  const probeDoc = async (discoveredUrls, paths, fallbackTitle, docType) => {
    const uniqueDiscovered = Array.from(new Set((discoveredUrls || []).filter(Boolean)));
    if (uniqueDiscovered.length > 0) {
      const discResults = await Promise.all(
        uniqueDiscovered.slice(0, 3).map(dUrl => probeUrlDirect(dUrl, fallbackTitle, docType))
      );
      const foundDisc = discResults.find(r => r?.doc);
      if (foundDisc) return foundDisc.doc;
      if (discResults.some(r => r?.status === 'rate_limited')) return null;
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
        if (batchResults.some(r => r?.status === 'rate_limited')) return null;
        accessDeniedCount += batchResults.filter(r => r?.status === 'denied').length;
        if (accessDeniedCount >= 2) break;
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
      const homeTimer = setTimeout(() => homeCtrl.abort(), Math.min(5000, Math.max(1500, deadlineMs - Date.now())));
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
            const abs = new URL(rawUrl, homeBase).href;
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
      '/privacy-policy/',
      '/privacy/',
      '/information/privacy.html',
      '/legal/privacy-policy',
      '/legal/privacy',
      '/terms/privacy/?locale=en_US',
      '/terms/privacy/',
      '/privacy-statement',
      '/privacy_policy',
      '/us/english/information/privacy-policy/',
      '/en/legal/privacy-policy'
    ], `Privacy Policy - ${cleanHost}`, 'privacy') : null,
    needTerms ? probeDoc(discoveredTermsCandidates, [
      '/terms/',
      '/terms-of-service/',
      '/terms-of-use/',
      '/terms-and-conditions/',
      '/information/terms-and-conditions.html',
      '/legal/user-agreement/',
      '/legal/terms-of-service',
      '/legal/terms-and-conditions',
      '/terms/terms-of-use/?locale=en_US',
      '/us/english/information/terms-and-conditions/'
    ], `Terms of Service - ${cleanHost}`, 'terms') : null
  ]);
  return { privacyPolicy: pDoc, termsOfService: tDoc };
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

  const needInitialServerFetch =
    force ||
    (!options.skipServerApi && (
      !merged ||
      merged.timedOut ||
      !isValidLiveLegalDoc(getPrivacyDocCandidate(merged)) ||
      !isValidLiveLegalDoc(getTermsDocCandidate(merged))
    ));

  if (needInitialServerFetch && !options.skipServerApi) {
    try {
      const apiCtrl = new AbortController();
      const apiTimer = setTimeout(() => apiCtrl.abort(), options.serverTimeoutMs || 22000);
      const res = await fetch(`/api/legal?url=${encodeURIComponent(targetUrl)}`, { signal: apiCtrl.signal });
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
        { timeoutMs: options.browserTimeoutMs || 9000 }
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
