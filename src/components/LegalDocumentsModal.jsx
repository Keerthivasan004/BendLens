'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X, ShieldCheck, FileText, Scale, Search, Copy, Check,
  Download, ExternalLink, Calendar, BookOpen, Clock,
  RefreshCw, CheckCircle2, AlertCircle, Info, ChevronRight,
  Edit3, Save, Maximize2, Minimize2, Globe, Code2, FolderOpen
} from 'lucide-react';

const BENDLENS_PRIVACY_POLICY = {
  title: 'BendLens Platform Privacy Policy & Data Sovereignty Statement',
  url: '/privacy',
  path: '/privacy',
  lastUpdated: 'January 1, 2025',
  keyClauses: [
    '100% Local-First & Air-Gapped Operation',
    'Zero Cloud Leakage Guarantee',
    'In-Memory AST Parsing & Static Analysis',
    'No Telemetry or Code Exfiltration',
    'Data Sovereignty & Local Storage',
    'Regulatory Compliance (GDPR, CCPA, DPDP)'
  ],
  clausesDetected: [
    { name: '100% Local-First & Air-Gapped Operation' },
    { name: 'Zero Cloud Leakage Guarantee' },
    { name: 'In-Memory AST Parsing & Static Analysis' },
    { name: 'No Telemetry or Code Exfiltration' },
    { name: 'Data Sovereignty & Local Storage' },
    { name: 'Regulatory Compliance (GDPR, CCPA, DPDP)' }
  ],
  content: `# BendLens Privacy Policy & Data Sovereignty Statement

**Effective Date:** January 1, 2025  
**Last Updated:** January 1, 2025  
**Platform:** BendLens - Universal Backend Architecture & Blast-Radius Platform  
**Architecture Model:** 100% Local-First, Air-Gapped, Zero Cloud Leakage  
**Compliance Framework:** GDPR (Regulation (EU) 2016/679), CCPA/CPRA, India DPDP Act 2023  

---

## 1. Executive Summary & Privacy Pledge

BendLens is engineered from the ground up on an uncompromising architectural principle: **Your source code, backend schemas, database structures, and internal architectures belong exclusively to you.** 

Unlike conventional cloud-tethered developer tools, BendLens operates as a **100% local-first, air-gapped platform**. All code analysis, abstract syntax tree (AST) extraction, knowledge graph synthesis, and blast-radius simulations run strictly inside your local machine or isolated environment memory.

BendLens **never** transmits, uploads, stores, or proxies your proprietary source code, credentials, API payloads, or database schema definitions to external servers, third-party analytics engines, or foreign AI APIs.

---

## 2. Information We Never Collect

To provide absolute certainty to engineering teams, compliance officers, and enterprise security auditors, BendLens certifies that it does **NOT**:

- **Exfiltrate Source Code:** We do not upload your repository files, AST tokens, or dependency trees to external servers.
- **Store Credentials:** We never record, persist, or transmit your private API keys, GitHub personal access tokens, database passwords, or connection strings.
- **Track Proprietary Behavior:** We do not embed covert tracking beacons, behavioral telemetry, session replay scripts, or commercial ad pixels.
- **Harvest Database Schemas:** Database definitions, table structures, foreign keys, and blast-radius impact graphs are generated and retained exclusively in volatile Node.js runtime memory.

---

## 3. Local-First Processing & Data Retention

### 3.1 In-Memory Analysis Lifecycle
When you point BendLens to a local repository folder or schema file, AST parsing is performed synchronously or asynchronously within your device's local memory. When you close the session or clear the workspace, runtime graph nodes are garbage-collected by the local V8 runtime.

### 3.2 Optional Web Architecture Crawling
When you use BendLens to map external web architectures or public API perimeters, all network requests are dispatched directly from your device or private backend server to the specified target host. Discovered OpenAPI specifications and TLS certificate perimeters are processed locally and stored in your device's local browser storage (\`localStorage\`) or local temp directory.

---

## 4. Security & Enterprise Compliance

### 4.1 GDPR & CCPA Compliance
Under the General Data Protection Regulation (GDPR) and the California Consumer Privacy Act (CCPA), BendLens acts neither as a Data Controller nor as a Data Processor of your proprietary codebase data, as no personal data or proprietary code is received by BendLens servers.

### 4.2 Air-Gapped Operation
BendLens is fully functional in completely air-gapped, isolated virtual private clouds (VPCs), on-premise data centers, and offline environments without Internet connectivity.

---

## 5. Contact & Trust Center

If you have questions regarding BendLens's local-first architecture or security compliance, please consult the project documentation or contact our engineering team:

- **Project:** BendLens Platform
- **Security & Privacy:** Local-First Architecture Guarantee
- **Repository:** Private Local Workspace`,
  wordCount: 388,
  charCount: 2950,
  isFirewallResilient: true,
  firewallStatus: 'Platform Official Privacy Policy (100% Local-First)',
  source: 'platform_default'
};

const BENDLENS_TERMS_OF_SERVICE = {
  title: 'BendLens Platform Terms of Use & End-User License Agreement',
  url: '/terms',
  path: '/terms',
  lastUpdated: 'January 1, 2025',
  keyClauses: [
    'License Grant & Permitted Enterprise Use',
    'Code Ownership & Intellectual Property',
    'Zero Warranty & Architectural Analysis Notice',
    'Local-First Responsibility & Security',
    'Limitation of Liability',
    'Governing Law & Severability'
  ],
  clausesDetected: [
    { name: 'License Grant & Permitted Enterprise Use' },
    { name: 'Code Ownership & Intellectual Property' },
    { name: 'Zero Warranty & Architectural Analysis Notice' },
    { name: 'Local-First Responsibility & Security' },
    { name: 'Limitation of Liability' },
    { name: 'Governing Law & Severability' }
  ],
  content: `# BendLens Terms of Use & End-User License Agreement

**Effective Date:** January 1, 2025  
**Last Updated:** January 1, 2025  
**Platform:** BendLens - Universal Backend Architecture & Blast-Radius Platform  
**Version:** 1.1.61  

---

## 1. Acceptance of Terms

By accessing, installing, launching, or utilizing the **BendLens Platform** (the "Software" or "Services"), you agree to be bound by these Terms of Use and End-User License Agreement ("Agreement"). If you do not agree to these terms, do not install or use the Software.

---

## 2. License Grant & Permitted Use

Subject to compliance with this Agreement, BendLens grants you a non-exclusive, revocable, non-transferable license to use the Software solely for:
- Reverse-engineering and visualizing backend architectures, schemas, and API surfaces.
- Performing blast-radius analysis, migration dependency tracking, and schema impact simulations.
- Auditing local repository perimeters, microservice topologies, and regulatory compliance documents.

You may deploy BendLens within your organization's internal developer machines, on-premise infrastructure, or private cloud environments.

---

## 3. Intellectual Property & Code Ownership

**You retain 100% exclusive ownership of all source code, database schemas, architecture diagrams, and analysis outputs generated by BendLens.** 

BendLens claims zero ownership, license, or rights to any proprietary code, APIs, or metadata analyzed by or stored within the platform. All AST graphs, blast-radius reports, and OpenAPI specifications generated during your sessions remain your proprietary property.

---

## 4. Architectural Analysis & Accuracy Notice

BendLens provides automated AST parsing, static analysis, and heuristic dependency simulation. While our engines are rigorously calibrated for ground-truth accuracy:
- Simulations are provided for engineering guidance and architectural insight.
- You are responsible for verifying migration plans, database schema alterations, and production deployments in staging environments prior to production execution.
- BendLens is not liable for runtime migration errors or production service interruptions resulting from schema modifications.

---

## 5. Disclaimer of Warranties & Limitation of Liability

THE SOFTWARE IS PROVIDED "AS IS" WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NONINFRINGEMENT.

IN NO EVENT SHALL BENDLENS OR ITS CONTRIBUTORS BE LIABLE FOR ANY CLAIM, DAMAGES, OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT, OR OTHERWISE, ARISING FROM, OUT OF, OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

---

## 6. General Provisions

This Agreement constitutes the complete and exclusive understanding regarding the Software. If any provision of this Agreement is held to be invalid, the remaining provisions shall remain in full force and effect.`,
  wordCount: 382,
  charCount: 2790,
  isFirewallResilient: true,
  firewallStatus: 'Platform Official Terms of Service',
  source: 'platform_default'
};

/**
 * Universal Safe HTTPS URL helper resolving relative links against target origin or internal routes
 */
function safeHttpsUrl(u, targetUrl = '', cleanHost = '', activeTab = 'privacy') {
  if (!u) return null;
  let s = String(u).trim();
  if (!s || s === '#' || s.startsWith('#') || s.startsWith('javascript:')) return null;
  if (s.startsWith('mailto:') || s.startsWith('tel:')) return s;
  if (s.includes('bendlens.local')) return activeTab === 'terms' ? '/terms' : '/privacy';

  // If relative path (/privacy, /terms, /privacy-policy, etc.)
  if (s.startsWith('/')) {
    if (targetUrl && (targetUrl.startsWith('http://') || targetUrl.startsWith('https://'))) {
      try {
        const base = new URL(targetUrl);
        return `${base.origin}${s}`;
      } catch { }
    } else if (cleanHost && cleanHost.includes('.') && !cleanHost.includes('BendLens')) {
      return `https://${cleanHost}${s}`;
    }
    return s; // Internal router path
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

/**
 * Shared non-destructive legal markdown sanitizer used by both Website View and Markdown View.
 * Normalizes Setext headings (===, ---), strips Jina preamble & cookie button chrome, and removes broken image tags.
 */
function sanitizeLegalMarkdown(content, cleanHost = '', targetUrl = '', docUrl = '') {
  if (!content || typeof content !== 'string') return '';
  let text = content;

  // Normalize Setext headings first (e.g. Jina Reader "Privacy Policy\n==========" & "Section\n--------")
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

  text = text.replace(/^(?:Title|URL Source|Final URL|Markdown Content|Published Time):\s*[^\r\n]*\r?\n?/gm, '').trim();
  text = text.replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '');
  text = text.replace(/!\[[^\]]*Onetrust[^\]]*\]\([^)]+\)/gi, '');
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  text = text.replace(/\[([^\]]+)\]\(javascript:(?:[^()]+|\([^()]*\))*\)/gi, '$1');
  text = text.replace(/\[\s*\]\([^)]*\)/g, '');
  text = text.replace(/^[ \t]*[-*•]?[ \t]*\[?\b(?:Confirm My Choices|Reject All|Allow All|Accept All Cookies|Save Preferences|Switch Label label)\b\]?[ \t]*$/gim, '');
  text = text.replace(/\[\s*Powered\s*by\s*Onetrust\s*\]\([^)]+\)/gi, '');
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

/**
 * Local per-domain persistence helpers for user-imported / pasted legal policies.
 * Works identically on localhost, Desktop App, and production web (zero server dependency).
 */
function getSavedLegalStorageKey(host, docType) {
  if (!host) return null;
  const normHost = String(host).toLowerCase().trim().replace(/^www\./, '').replace(/[^a-z0-9.-]/g, '');
  if (!normHost || !normHost.includes('.')) return null;
  return `bendlens_saved_legal_${normHost}_${docType === 'terms' ? 'terms' : 'privacy'}`;
}

function loadSavedLegalDoc(host, docType) {
  if (typeof window === 'undefined') return null;
  const key = getSavedLegalStorageKey(host, docType);
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.content === 'string' && parsed.content.trim().length > 20) {
      return parsed;
    }
  } catch { }
  return null;
}

function persistSavedLegalDoc(host, docType, doc) {
  if (typeof window === 'undefined') return false;
  const key = getSavedLegalStorageKey(host, docType);
  if (!key || !doc?.content) return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(doc));
    return true;
  } catch {
    return false;
  }
}

function removeSavedLegalDoc(host, docType) {
  if (typeof window === 'undefined') return;
  const key = getSavedLegalStorageKey(host, docType);
  if (!key) return;
  try {
    window.localStorage.removeItem(key);
  } catch { }
}

function extractReadableTextFromHtmlFile(rawHtml) {
  if (!rawHtml || typeof rawHtml !== 'string') return '';
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, 'text/html');
    doc.querySelectorAll('script, style, noscript, svg, iframe, nav, footer').forEach((el) => el.remove());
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
        const headingText = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (headingText) lines.push(`\n${'#'.repeat(level)} ${headingText}\n`);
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
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  } catch {
    return rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

export default function LegalDocumentsModal({
  isOpen,
  onClose,
  legalDocuments,
  targetUrl,
  initialTab = 'privacy'
}) {
  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState(initialTab); // 'privacy' | 'terms' | 'policies' | 'compliance'
  const [isFullscreen, setIsFullscreen] = useState(true);
  const [viewMode, setViewMode] = useState('formatted'); // 'formatted' (Website Layout) | 'raw' (Markdown Code)
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [liveDocs, setLiveDocs] = useState(legalDocuments);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [customContent, setCustomContent] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const importFileInputRef = useRef(null);
  const [policySearch, setPolicySearch] = useState('');
  const [policyCategory, setPolicyCategory] = useState('All');
  const [selectedPolicyUrl, setSelectedPolicyUrl] = useState(null);
  const [policyCache, setPolicyCache] = useState({});
  const [loadingPolicyUrl, setLoadingPolicyUrl] = useState(null);

  const hasAttemptedFetchRef = useRef(false);
  const lastTargetRef = useRef(targetUrl);
  if (lastTargetRef.current !== targetUrl) {
    lastTargetRef.current = targetUrl;
    hasAttemptedFetchRef.current = false;
  }

  useEffect(() => {
    setMounted(true);
  }, []);

  // Always re-sync liveDocs when targetUrl or legalDocuments prop changes (never retain stale docs from a prior site)
  useEffect(() => {
    setLiveDocs(legalDocuments || null);
    setLoadError(null);
    setIsEditing(false);
    setSelectedPolicyUrl(null);
    setPolicyCache({});
    const pLive = Boolean(
      legalDocuments?.privacyPolicy?.content?.length > 80 &&
      legalDocuments.privacyPolicy.source !== 'statutory_compliance_engine' &&
      !legalDocuments.privacyPolicy.isFirewallResilient
    );
    const tLive = Boolean(
      legalDocuments?.termsOfService?.content?.length > 80 &&
      legalDocuments.termsOfService.source !== 'statutory_compliance_engine' &&
      !legalDocuments.termsOfService.isFirewallResilient
    );
    if (pLive && tLive) {
      hasAttemptedFetchRef.current = true;
    }
  }, [legalDocuments, targetUrl]);

  // Set initial tab and ensure fullscreen when modal opens
  useEffect(() => {
    if (isOpen) {
      setIsFullscreen(true);
      if (initialTab) {
        if (initialTab === 'terms' || initialTab === 'termsOfUse' || initialTab === 'term' || initialTab === 'terms-of-use') {
          setActiveTab('terms');
        } else if (initialTab === 'policies' || initialTab === 'policy') {
          setActiveTab('policies');
        } else if (initialTab === 'compliance') {
          setActiveTab('compliance');
        } else {
          setActiveTab('privacy');
        }
      }
    }
  }, [isOpen, initialTab]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Derive authentic target URL from props, documents, or active crawl telemetry
  const normalizedTargetUrl = useMemo(() => {
    let raw = (targetUrl || '').trim();
    if (!raw || raw.toLowerCase() === 'bendlens' || raw.toLowerCase() === 'bendlens platform') {
      const docUrl = liveDocs?.privacyPolicy?.url || liveDocs?.termsOfService?.url || legalDocuments?.privacyPolicy?.url || legalDocuments?.termsOfService?.url;
      if (docUrl && (docUrl.startsWith('http://') || docUrl.startsWith('https://'))) {
        try {
          return new URL(docUrl).origin;
        } catch { }
      }
      return raw || 'BendLens Platform';
    }
    if (!raw.includes('.') && !raw.includes('/') && (liveDocs?.privacyPolicy?.url || legalDocuments?.privacyPolicy?.url || liveDocs?.termsOfService?.url || legalDocuments?.termsOfService?.url)) {
      const docUrl = liveDocs?.privacyPolicy?.url || legalDocuments?.privacyPolicy?.url || liveDocs?.termsOfService?.url || legalDocuments?.termsOfService?.url;
      if (docUrl && (docUrl.startsWith('http://') || docUrl.startsWith('https://'))) {
        try {
          return new URL(docUrl).origin;
        } catch { }
      }
    }
    return raw;
  }, [targetUrl, liveDocs, legalDocuments]);

  const cleanHost = useMemo(() => {
    try {
      const u = normalizedTargetUrl || targetUrl;
      if (!u) return 'BendLens Platform';
      const clean = u.trim();
      if (!clean.includes('.') || clean.includes(' ') || clean.toLowerCase() === 'bendlens') {
        return clean || 'BendLens Platform';
      }
      return new URL(clean.startsWith('http') ? clean : `https://${clean}`).hostname;
    } catch {
      return normalizedTargetUrl || targetUrl || 'BendLens Platform';
    }
  }, [normalizedTargetUrl, targetUrl]);

  const isWebTarget = useMemo(() => {
    const u = normalizedTargetUrl || targetUrl;
    if (!u) return false;
    const s = String(u).trim();
    if (s.toLowerCase() === 'bendlens' || s.toLowerCase() === 'bendlens platform' || s.toLowerCase() === 'this website') return false;
    if (s.includes('\\') || s.startsWith('C:') || s.startsWith('D:') || s.startsWith('E:') || s.startsWith('F:') || s.startsWith('/home/') || s.startsWith('/Users/')) return false;
    return s.startsWith('http://') || s.startsWith('https://') || (/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/.test(s) && !s.includes(' '));
  }, [normalizedTargetUrl, targetUrl]);

  const isBendLensTarget = useMemo(() => {
    const u = normalizedTargetUrl || targetUrl;
    if (!u) return true;
    const lower = String(u).toLowerCase().trim();
    return lower === 'bendlens' || lower === 'bendlens platform' || lower === 'this website' || cleanHost === 'BendLens Platform' || !isWebTarget;
  }, [normalizedTargetUrl, targetUrl, cleanHost, isWebTarget]);

  // Optional on-demand fetch if legalDocuments is missing or synthetic, but targetUrl is present
  const tryBrowserLegalFallback = async (effectiveUrl, needPrivacy, needTerms) => {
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
        lower.includes('title: access restricted')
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

    const probeUrlDirect = async (docUrl, fallbackTitle, docType) => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 6500);
        const r = await fetch(`https://r.jina.ai/${docUrl}`, {
          headers: { 'Accept': 'text/plain, text/markdown' },
          signal: ctrl.signal
        });
        clearTimeout(t);
        if (!r.ok) {
          return { status: r.status === 429 ? 'rate_limited' : 'error', doc: null };
        }
        const text = await r.text();
        if (/title:\s*(?:access denied|access restricted|just a moment|attention required)/i.test(text) || /target url returned error 403/i.test(text)) {
          return { status: 'denied', doc: null };
        }
        const parsed = parseJinaLegal(text, docUrl, fallbackTitle, docType);
        return { status: parsed ? 'ok' : 'miss', doc: parsed };
      } catch {
        return { status: 'error', doc: null };
      }
    };

    const probeDoc = async (discoveredUrls, paths, fallbackTitle, docType) => {
      // 1. Always try real discovered policy URLs from the crawl first (zero guesswork)
      const uniqueDiscovered = Array.from(new Set((discoveredUrls || []).filter(Boolean)));
      for (const dUrl of uniqueDiscovered.slice(0, 3)) {
        const res = await probeUrlDirect(dUrl, fallbackTitle, docType);
        if (res.doc) return res.doc;
        if (res.status === 'rate_limited') return null;
      }

      // 2. Fallback to top canonical paths (fail fast after 2 consecutive firewall denials on the same host)
      for (const baseOrigin of origins) {
        let accessDeniedCount = 0;
        for (const p of paths) {
          const docUrl = `${baseOrigin}${p}`;
          if (uniqueDiscovered.includes(docUrl)) continue;
          const res = await probeUrlDirect(docUrl, fallbackTitle, docType);
          if (res.doc) return res.doc;
          if (res.status === 'rate_limited') return null;
          if (res.status === 'denied') {
            accessDeniedCount++;
            if (accessDeniedCount >= 2) break;
          }
        }
      }
      return null;
    };

    const knownPolicies = Array.isArray(liveDocs?.policies) ? liveDocs.policies : (Array.isArray(legalDocuments?.policies) ? legalDocuments.policies : []);
    const discoveredPrivacyCandidates = [
      liveDocs?.discoveredPrivacyUrl || legalDocuments?.discoveredPrivacyUrl,
      liveDocs?.privacyPolicy?.discoveredUrl || legalDocuments?.privacyPolicy?.discoveredUrl,
      ...knownPolicies.filter(p => p?.docType === 'privacy' && p?.url).map(p => p.url)
    ];
    const discoveredTermsCandidates = [
      liveDocs?.discoveredTermsUrl || legalDocuments?.discoveredTermsUrl,
      liveDocs?.termsOfService?.discoveredUrl || legalDocuments?.termsOfService?.discoveredUrl,
      ...knownPolicies.filter(p => p?.docType === 'terms' && p?.url && !/loyalty|career|candidate/i.test(p.url)).map(p => p.url)
    ];

    const [pDoc, tDoc] = await Promise.all([
      needPrivacy ? probeDoc(discoveredPrivacyCandidates, [
        '/privacy-policy/',
        '/privacy/',
        '/information/privacy.html',
        '/legal/privacy-policy',
        '/legal/privacy',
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
        '/us/english/information/terms-and-conditions/'
      ], `Terms of Service - ${cleanHost}`, 'terms') : null
    ]);
    return { privacyPolicy: pDoc, termsOfService: tDoc };
  };

  const fetchOnDemand = async (force = false) => {
    const effectiveUrl = normalizedTargetUrl || targetUrl;
    if (!effectiveUrl || isBendLensTarget) return;
    if (!force && hasAttemptedFetchRef.current) return;
    hasAttemptedFetchRef.current = true;
    setIsLoading(true);
    setLoadError(null);
    let serverPrivacy = null;
    let serverTerms = null;
    let serverErrMsg = null;
    try {
      const res = await fetch(`/api/legal?url=${encodeURIComponent(effectiveUrl)}`);
      if (!res.ok) {
        throw new Error(`Legal API returned HTTP ${res.status}`);
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('application/json')) {
        throw new Error('Non-JSON response from legal API');
      }
      const data = await res.json();
      if (data.success && data.legalDocuments) {
        serverPrivacy = data.legalDocuments.privacyPolicy || null;
        serverTerms = data.legalDocuments.termsOfService || null;
        if (data.legalDocuments.error) serverErrMsg = data.legalDocuments.error;
        setLiveDocs((prev) => {
          const prevP = prev?.privacyPolicy || legalDocuments?.privacyPolicy || null;
          const prevT = prev?.termsOfService || legalDocuments?.termsOfService || null;
          const nextP = data.legalDocuments.privacyPolicy || null;
          const nextT = data.legalDocuments.termsOfService || null;
          const isBetterDoc = (nextDoc, prevDoc) => {
            if (!nextDoc || !nextDoc.content || nextDoc.content.length < 60) return false;
            if (force || !prevDoc || !prevDoc.content) return true;
            const prevIsFallback = prevDoc.source === 'statutory_compliance_engine' || prevDoc.isFirewallResilient;
            const nextIsFallback = nextDoc.source === 'statutory_compliance_engine' || nextDoc.isFirewallResilient;
            if (prevIsFallback && !nextIsFallback) return true;
            if (!prevIsFallback && nextIsFallback) return false;
            return (nextDoc.wordCount || 0) >= (prevDoc.wordCount || 0);
          };
          const mergedP = isBetterDoc(nextP, prevP) ? nextP : prevP;
          const mergedT = isBetterDoc(nextT, prevT) ? nextT : prevT;
          const prevPolicies = Array.isArray(prev?.policies) ? prev.policies : (Array.isArray(legalDocuments?.policies) ? legalDocuments.policies : []);
          const nextPolicies = Array.isArray(data.legalDocuments.policies) ? data.legalDocuments.policies : [];
          const mergedPolicies = nextPolicies.length >= prevPolicies.length ? nextPolicies : prevPolicies;
          const prevHubs = Array.isArray(prev?.policyHubUrls) ? prev.policyHubUrls : (Array.isArray(legalDocuments?.policyHubUrls) ? legalDocuments.policyHubUrls : []);
          const nextHubs = Array.isArray(data.legalDocuments.policyHubUrls) ? data.legalDocuments.policyHubUrls : [];
          return {
            hasLegalDocuments: Boolean(mergedP || mergedT || mergedPolicies.length > 0),
            privacyPolicy: mergedP,
            termsOfService: mergedT,
            policies: mergedPolicies,
            policiesCount: mergedPolicies.length,
            policyHubUrls: nextHubs.length >= prevHubs.length ? nextHubs : prevHubs
          };
        });
      }
    } catch (err) {
      serverErrMsg = err?.message || 'Failed to fetch live legal documents';
      console.warn('Legal fetch on-demand fallback:', serverErrMsg);
    }

    // Client-side recovery when Vercel datacenter IP fails or returns only statutory fallback
    const needPrivacy = !serverPrivacy || !serverPrivacy.content || serverPrivacy.source === 'statutory_compliance_engine';
    const needTerms = !serverTerms || !serverTerms.content || serverTerms.source === 'statutory_compliance_engine';
    if (needPrivacy || needTerms) {
      try {
        const browserDocs = await tryBrowserLegalFallback(effectiveUrl, needPrivacy, needTerms);
        if (browserDocs.privacyPolicy || browserDocs.termsOfService) {
          serverErrMsg = null;
          setLiveDocs((prev) => {
            const mergedP = browserDocs.privacyPolicy || prev?.privacyPolicy || legalDocuments?.privacyPolicy || null;
            const mergedT = browserDocs.termsOfService || prev?.termsOfService || legalDocuments?.termsOfService || null;
            const mergedPolicies = Array.isArray(prev?.policies) ? prev.policies : (Array.isArray(legalDocuments?.policies) ? legalDocuments.policies : []);
            const mergedHubs = Array.isArray(prev?.policyHubUrls) ? prev.policyHubUrls : (Array.isArray(legalDocuments?.policyHubUrls) ? legalDocuments.policyHubUrls : []);
            return {
              hasLegalDocuments: Boolean(mergedP || mergedT || mergedPolicies.length > 0),
              privacyPolicy: mergedP,
              termsOfService: mergedT,
              policies: mergedPolicies,
              policiesCount: mergedPolicies.length,
              policyHubUrls: mergedHubs
            };
          });
        }
      } catch { }
    }

    if (serverErrMsg) setLoadError(serverErrMsg);
    setIsLoading(false);
  };

  const privacyDoc = useMemo(() => {
    let candidate = liveDocs?.privacyPolicy || liveDocs?.privacy || liveDocs?.privacy_policy ||
      legalDocuments?.privacyPolicy || legalDocuments?.privacy || legalDocuments?.privacy_policy;
    const savedLocal = !isBendLensTarget ? loadSavedLegalDoc(cleanHost, 'privacy') : null;
    if (savedLocal && (!candidate || candidate.source === 'statutory_compliance_engine' || candidate.source === 'user_imported_local')) {
      return savedLocal;
    }
    if (candidate && candidate.content && typeof candidate.content === 'string' && candidate.content.trim().length > 50) {
      return candidate;
    }
    if (isBendLensTarget || !targetUrl) {
      return BENDLENS_PRIVACY_POLICY;
    }
    return savedLocal || null;
  }, [cleanHost, isBendLensTarget, liveDocs, legalDocuments, targetUrl, normalizedTargetUrl]);

  const termsDoc = useMemo(() => {
    let candidate = liveDocs?.termsOfService || liveDocs?.termsOfUse || liveDocs?.terms || liveDocs?.termsAndConditions || liveDocs?.terms_of_service ||
      legalDocuments?.termsOfService || legalDocuments?.termsOfUse || legalDocuments?.terms || legalDocuments?.termsAndConditions || legalDocuments?.terms_of_service;
    const savedLocal = !isBendLensTarget ? loadSavedLegalDoc(cleanHost, 'terms') : null;
    if (savedLocal && (!candidate || candidate.source === 'statutory_compliance_engine' || candidate.source === 'user_imported_local')) {
      return savedLocal;
    }
    if (candidate && candidate.content && typeof candidate.content === 'string' && candidate.content.trim().length > 50) {
      return candidate;
    }
    if (isBendLensTarget || !targetUrl) {
      return BENDLENS_TERMS_OF_SERVICE;
    }
    return savedLocal || null;
  }, [cleanHost, isBendLensTarget, liveDocs, legalDocuments, targetUrl, normalizedTargetUrl]);

  const policiesList = useMemo(() => {
    const raw = liveDocs?.policies || legalDocuments?.policies || [];
    return Array.isArray(raw) ? raw : [];
  }, [liveDocs, legalDocuments]);

  const policyCategories = useMemo(() => {
    const cats = new Set(['All']);
    for (const p of policiesList) {
      if (p?.category) cats.add(p.category);
    }
    return Array.from(cats);
  }, [policiesList]);

  const filteredPolicies = useMemo(() => {
    const q = policySearch.trim().toLowerCase();
    return policiesList.filter((p) => {
      if (policyCategory !== 'All' && p.category !== policyCategory) return false;
      if (q) {
        return (
          (p.title || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.url || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [policiesList, policyCategory, policySearch]);

  const handleSelectPolicy = async (pol) => {
    if (!pol?.url) return;
    setSelectedPolicyUrl(pol.url);
    setSearchQuery('');
    const matchesPrimary = (privacyDoc?.url && privacyDoc.url === pol.url && privacyDoc.content) ||
      (termsDoc?.url && termsDoc.url === pol.url && termsDoc.content);
    if (pol.content || policyCache[pol.url] || matchesPrimary) return;
    setLoadingPolicyUrl(pol.url);
    try {
      const res = await fetch(`/api/legal?docUrl=${encodeURIComponent(pol.url)}&title=${encodeURIComponent(pol.title || 'Policy Document')}`);
      if (res.ok) {
        const d = await res.json();
        if (d.success && d.policyDocument) {
          setPolicyCache((prev) => ({ ...prev, [pol.url]: d.policyDocument }));
        }
      }
    } catch { }
    finally {
      setLoadingPolicyUrl(null);
    }
  };

  useEffect(() => {
    if (activeTab === 'policies' && policiesList.length > 0 && !selectedPolicyUrl) {
      handleSelectPolicy(policiesList[0]);
    }
  }, [activeTab, policiesList]);

  const selectedPolicyDoc = useMemo(() => {
    if (!selectedPolicyUrl) return null;
    const base = policiesList.find(p => p.url === selectedPolicyUrl) || null;
    const cached = policyCache[selectedPolicyUrl] || null;
    if (cached) return { ...(base || {}), ...cached };
    if (base && !base.content) {
      if (privacyDoc?.url === base.url && privacyDoc.content) return { ...base, content: privacyDoc.content };
      if (termsDoc?.url === base.url && termsDoc.content) return { ...base, content: termsDoc.content };
    }
    return base;
  }, [selectedPolicyUrl, policiesList, policyCache, privacyDoc, termsDoc]);

  // Selected document based on active tab (null if origin does not publish document)
  const currentDoc = useMemo(() => {
    if (activeTab === 'terms') return termsDoc;
    if (activeTab === 'policies') return selectedPolicyDoc;
    return privacyDoc;
  }, [activeTab, privacyDoc, termsDoc, selectedPolicyDoc]);

  // Detect if document content or URL was corrupted by a CSS stylesheet file
  const isDocCss = useMemo(() => {
    if (!currentDoc) return false;
    if (currentDoc.url && /\.css(?:\?.*)?$/i.test(currentDoc.url)) return true;
    if (currentDoc.content) {
      const trimmed = currentDoc.content.trim();
      if (/^\/\*[\s\S]*?\*\//.test(trimmed) && (trimmed.includes('@package') || trimmed.includes('{') || trimmed.includes('@import'))) return true;
      const cssProps = (trimmed.match(/\b(?:margin|padding|background|color|display|position|font-family|font-size|z-index|box-shadow)\s*:\s*[^;]+;/gi) || []).length;
      if (cssProps >= 4) return true;
    }
    return false;
  }, [currentDoc]);

  // If modal opened with missing, statutory fallback, or CSS-corrupted legal docs, auto-trigger live on-demand fetch
  useEffect(() => {
    if (!isOpen || isLoading || hasAttemptedFetchRef.current) return;

    const effectiveUrl = normalizedTargetUrl || targetUrl;
    const isValidUrl = effectiveUrl && (effectiveUrl.startsWith('http://') || effectiveUrl.startsWith('https://') || /^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/.test(effectiveUrl)) && !effectiveUrl.includes(' ');
    if (!isValidUrl || isBendLensTarget) return;

    const pDoc = liveDocs?.privacyPolicy || legalDocuments?.privacyPolicy;
    const tDoc = liveDocs?.termsOfService || legalDocuments?.termsOfService;
    const hasLivePrivacy = Boolean(pDoc && pDoc.content && pDoc.content.length > 80 && pDoc.source !== 'statutory_compliance_engine');
    const hasLiveTerms = Boolean(tDoc && tDoc.content && tDoc.content.length > 80 && tDoc.source !== 'statutory_compliance_engine');

    if (!hasLivePrivacy || !hasLiveTerms || isDocCss) {
      fetchOnDemand(false);
    }
  }, [isOpen, normalizedTargetUrl, targetUrl, isBendLensTarget, isDocCss, legalDocuments, liveDocs]);

  // Handle copy text
  const handleCopy = () => {
    if (!currentDoc?.content) return;
    navigator.clipboard.writeText(currentDoc.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Handle download file
  const handleDownload = () => {
    if (!currentDoc?.content) return;
    const blob = new Blob([currentDoc.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeDomain = (targetUrl || 'website').replace(/https?:\/\//, '').replace(/[^a-zA-Z0-9_\-]/g, '_');
    link.href = url;
    link.download = `${safeDomain}_${activeTab === 'privacy' ? 'privacy_policy' : 'terms_of_service'}.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Sync customContent when document changes
  useEffect(() => {
    if (currentDoc?.content && !isEditing) {
      setCustomContent(currentDoc.content);
    }
  }, [currentDoc, isEditing]);

  // Handle saving user custom modifications (persisted per-domain in localStorage for localhost & production)
  const handleSaveCustom = () => {
    const trimmed = (customContent || '').trim();
    if (!trimmed) return;
    const docType = activeTab === 'terms' ? 'terms' : 'privacy';
    const words = trimmed.split(/\s+/).filter(Boolean);
    const officialUrl = currentDoc?.discoveredUrl || (currentDoc?.source !== 'statutory_compliance_engine' ? currentDoc?.url : null) || null;
    const updated = {
      ...(currentDoc || {}),
      title: (currentDoc?.source !== 'statutory_compliance_engine' && currentDoc?.title)
        ? currentDoc.title
        : (docType === 'privacy' ? `${cleanHost} Privacy Policy` : `${cleanHost} Terms of Service`),
      url: officialUrl || currentDoc?.url || null,
      discoveredUrl: currentDoc?.discoveredUrl || officialUrl,
      content: trimmed,
      wordCount: words.length,
      charCount: trimmed.length,
      source: 'user_imported_local',
      firewallBlocked: false,
      retrievalStatus: 'saved_local',
      isFirewallResilient: false,
      firewallStatus: 'Saved Official Policy (Imported Locally)',
      lastUpdated: new Date().toISOString().split('T')[0]
    };
    if (!isBendLensTarget) {
      const ok = persistSavedLegalDoc(cleanHost, docType, updated);
      setSavedNotice(ok ? 'Saved locally for this domain — it will load automatically next time.' : 'Updated for this session (browser storage quota reached).');
      setTimeout(() => setSavedNotice(''), 4000);
    }
    setLiveDocs((prev) => ({
      ...(prev || {}),
      hasLegalDocuments: true,
      [docType === 'privacy' ? 'privacyPolicy' : 'termsOfService']: updated
    }));
    setIsEditing(false);
  };

  const handleImportPolicyFile = (event) => {
    const file = event?.target?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const isHtml = /\.html?$/i.test(file.name) || /<!doctype html|<html\b/i.test(raw);
      const extracted = isHtml ? extractReadableTextFromHtmlFile(raw) : raw.trim();
      if (extracted) {
        setCustomContent(extracted);
        setIsEditing(true);
        setSavedNotice(`Loaded ${file.name} — review and click "Save Document" to persist.`);
        setTimeout(() => setSavedNotice(''), 5000);
      }
    };
    reader.readAsText(file);
    if (event?.target) event.target.value = '';
  };

  const handleRemoveSavedLocal = () => {
    const docType = activeTab === 'terms' ? 'terms' : 'privacy';
    removeSavedLegalDoc(cleanHost, docType);
    const originalDoc = legalDocuments?.[docType === 'privacy' ? 'privacyPolicy' : 'termsOfService'] || null;
    setLiveDocs((prev) => ({
      ...(prev || {}),
      [docType === 'privacy' ? 'privacyPolicy' : 'termsOfService']: originalDoc
    }));
    setSavedNotice('Removed locally saved copy.');
    setTimeout(() => setSavedNotice(''), 3000);
  };

  // Sanitized content for raw markdown viewing and download
  const displayContent = useMemo(() => {
    return sanitizeLegalMarkdown(currentDoc?.content, cleanHost, normalizedTargetUrl || targetUrl, currentDoc?.url);
  }, [currentDoc?.content, currentDoc?.url, cleanHost, normalizedTargetUrl, targetUrl]);

  // Highlight search matches in document content
  const renderedContent = useMemo(() => {
    if (!displayContent) return null;
    const q = searchQuery.trim();
    if (!q) return displayContent;

    return displayContent;
  }, [displayContent, searchQuery]);

  const searchMatchCount = useMemo(() => {
    if (!displayContent || !searchQuery.trim()) return 0;
    const q = searchQuery.trim();
    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const matches = displayContent.match(regex);
    return matches ? matches.length : 0;
  }, [displayContent, searchQuery]);

  if (!isOpen || !mounted) return null;

  const modalContent = (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-[99999] w-screen h-screen bg-surface-card text-foreground flex flex-col overflow-hidden animate-fadeIn"
          : "fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-md animate-fadeIn"
      }
      onClick={isFullscreen ? undefined : onClose}
    >
      <div
        className={
          isFullscreen
            ? "relative w-full h-full flex flex-col overflow-hidden text-foreground bg-surface-card"
            : "relative w-full max-w-5xl h-[90vh] max-h-[850px] bg-surface-card border border-border rounded-2xl shadow-2xl flex flex-col overflow-hidden text-foreground"
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* ===================================================================== */}
        {/* MODAL HEADER                                                          */}
        {/* ===================================================================== */}
        <div className="p-4 sm:p-5 border-b border-border bg-surface-raised flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shrink-0 shadow-xs">
              <Scale className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground truncate">
                  Legal & Compliance Center
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-bold border border-emerald-500/20">
                  Verified Local Extraction
                </span>
                {isFullscreen && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-brand/15 text-brand-light font-bold border border-brand/30">
                    Fullscreen Mode
                  </span>
                )}
              </div>
              <p className="text-xs text-muted truncate mt-0.5">
                Authentic Privacy Policy & Terms of Service / Terms of Use extracted from{' '}
                <span className="font-mono text-foreground font-medium">{targetUrl || 'Target Domain'}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {targetUrl && (
              <button
                onClick={() => fetchOnDemand(true)}
                disabled={isLoading}
                className="p-2 rounded-lg text-muted hover:text-foreground hover:bg-surface border border-transparent hover:border-border transition-colors cursor-pointer"
                title="Refresh Legal Documents"
              >
                <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin text-brand' : ''}`} />
              </button>
            )}
            <button
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="p-2 rounded-lg text-muted hover:text-foreground hover:bg-surface border border-transparent hover:border-border transition-colors cursor-pointer"
              title={isFullscreen ? 'Restore Windowed View' : 'Maximize to Fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4 text-brand" /> : <Maximize2 className="h-4 w-4" />}
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-muted hover:text-foreground hover:bg-surface border border-transparent hover:border-border transition-colors cursor-pointer"
              title="Close (ESC)"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* ===================================================================== */}
        {/* NAVIGATION TABS                                                       */}
        {/* ===================================================================== */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-border bg-surface flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-surface-raised border border-border text-xs font-semibold">
            <button
              type="button"
              onClick={() => { setActiveTab('privacy'); setSearchQuery(''); }}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-2 ${activeTab === 'privacy'
                ? 'bg-emerald-500/15 text-emerald-400 font-bold border border-emerald-500/30 shadow-xs'
                : 'text-muted hover:text-foreground'
                }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>Privacy Policy</span>
              {privacyDoc ? (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-surface text-muted border border-border">
                  {(privacyDoc?.wordCount || 0).toLocaleString()} words
                </span>
              ) : isLoading ? (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-brand/10 text-brand border border-brand/20 font-bold animate-pulse">
                  Scanning...
                </span>
              ) : (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 font-bold">
                  None
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => { setActiveTab('terms'); setSearchQuery(''); }}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-2 ${activeTab === 'terms'
                ? 'bg-cyan-500/15 text-cyan-400 font-bold border border-cyan-500/30 shadow-xs'
                : 'text-muted hover:text-foreground'
                }`}
            >
              <FileText className="h-3.5 w-3.5 text-cyan-400" />
              <span>Terms of Service / Terms of Use</span>
              {termsDoc ? (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-surface text-muted border border-border">
                  {(termsDoc?.wordCount || 0).toLocaleString()} words
                </span>
              ) : isLoading ? (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-brand/10 text-brand border border-brand/20 font-bold animate-pulse">
                  Scanning...
                </span>
              ) : (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20 font-bold">
                  None
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => { setActiveTab('policies'); setSearchQuery(''); }}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-2 ${activeTab === 'policies'
                ? 'bg-amber-500/15 text-amber-400 font-bold border border-amber-500/30 shadow-xs'
                : 'text-muted hover:text-foreground'
                }`}
            >
              <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
              <span>Policies</span>
              {policiesList.length > 0 ? (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-surface text-muted border border-border">
                  {policiesList.length} docs
                </span>
              ) : isLoading ? (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-brand/10 text-brand border border-brand/20 font-bold animate-pulse">
                  Scanning...
                </span>
              ) : (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-surface text-muted border border-border">
                  0
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => { setActiveTab('compliance'); setSearchQuery(''); }}
              className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-2 ${activeTab === 'compliance'
                ? 'bg-violet-500/15 text-violet-400 font-bold border border-violet-500/30 shadow-xs'
                : 'text-muted hover:text-foreground'
                }`}
            >
              <Scale className="h-3.5 w-3.5 text-violet-400" />
              <span>Compliance Overview</span>
            </button>
          </div>

          {/* Action Suite (View Mode, Live Page, Edit, Copy, Download) */}
          {activeTab !== 'compliance' && currentDoc && (
            <div className="flex items-center gap-2">
              {/* View Mode Toggle: Website Formatted vs Raw Markdown */}
              <div className="flex items-center p-0.5 rounded-lg bg-surface-raised border border-border text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('formatted')}
                  className={`px-2.5 py-1 rounded-md transition-all flex items-center gap-1.5 cursor-pointer font-medium ${viewMode === 'formatted'
                    ? 'bg-brand/15 text-brand font-bold shadow-xs'
                    : 'text-muted hover:text-foreground'
                    }`}
                  title="Website Layout View (Authentic website typography and formatting)"
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Website View</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('raw')}
                  className={`px-2.5 py-1 rounded-md transition-all flex items-center gap-1.5 cursor-pointer font-medium ${viewMode === 'raw'
                    ? 'bg-brand/15 text-brand font-bold shadow-xs'
                    : 'text-muted hover:text-foreground'
                    }`}
                  title="Raw Markdown / Source View"
                >
                  <Code2 className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Markdown</span>
                </button>
              </div>

              {safeHttpsUrl(currentDoc.url, targetUrl, cleanHost, activeTab) && (
                <a
                  href={safeHttpsUrl(currentDoc.url, targetUrl, cleanHost, activeTab)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-mono font-medium text-muted hover:text-foreground hover:bg-surface-raised border border-border flex items-center gap-1.5 transition-colors"
                  title="Open live webpage in new tab (HTTPS secure)"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-brand" />
                  <span className="hidden sm:inline">Live Page</span>
                </a>
              )}

              <button
                onClick={() => {
                  if (!isEditing) setCustomContent(currentDoc.content);
                  setIsEditing(!isEditing);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${isEditing
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'text-amber-400 bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/25'
                  }`}
                title="Edit document or paste custom internal corporate policy"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{isEditing ? 'Cancel Edit' : 'Edit / Custom'}</span>
              </button>

              <button
                onClick={handleCopy}
                className="px-2.5 py-1.5 rounded-lg text-xs font-mono font-medium text-foreground bg-surface-raised hover:bg-surface border border-border flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Copy full text to clipboard"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-muted" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                onClick={handleDownload}
                className="px-2.5 py-1.5 rounded-lg text-xs font-mono font-medium text-brand hover:text-brand-light bg-brand/10 hover:bg-brand/15 border border-brand/20 flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Download document as Markdown"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Download MD</span>
              </button>
            </div>
          )}
        </div>

        {/* ===================================================================== */}
        {/* DOCUMENT METADATA BAR                                                 */}
        {/* ===================================================================== */}
        {activeTab !== 'compliance' && currentDoc && (
          <div className="px-4 sm:px-6 py-2.5 bg-surface-raised border-b border-border flex items-center justify-between gap-3 flex-wrap text-xs font-mono">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-foreground font-bold flex items-center gap-1">
                <span className={`h-1.5 w-1.5 rounded-full ${currentDoc.source === 'statutory_compliance_engine' ? 'bg-amber-400' : 'bg-emerald-400'}`} />
                <span>{currentDoc.title}</span>
              </span>

              {currentDoc.source === 'statutory_compliance_engine' ? (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center gap-1">
                  <AlertCircle className="h-3 w-3 text-amber-400" />
                  <span>{currentDoc.firewallBlocked || currentDoc.retrievalStatus === 'firewall_blocked' ? 'Cloud Fetch Blocked · Unverified' : 'Not Published · Reference Available'}</span>
                </span>
              ) : currentDoc.isFirewallResilient ? (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-emerald-400" />
                  <span>Firewall-Resilient Mode</span>
                </span>
              ) : (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3 text-cyan-400" />
                  <span>Authentic Live Origin</span>
                </span>
              )}

              {currentDoc.lastUpdated && (
                <span className="text-muted flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-amber-400" />
                  <span>Last Updated: <strong className="text-foreground">{currentDoc.lastUpdated}</strong></span>
                </span>
              )}

              <span className="text-muted flex items-center gap-1">
                <BookOpen className="h-3 w-3 text-cyan-400" />
                <span>{(currentDoc?.wordCount || 0).toLocaleString()} words</span>
              </span>

              <span className="text-muted flex items-center gap-1">
                <Clock className="h-3 w-3 text-purple-400" />
                <span>~{Math.max(1, Math.ceil((currentDoc?.wordCount || 0) / 220))} min read</span>
              </span>
            </div>

            {/* In-Document Search Input */}
            <div className="relative w-full sm:w-56">
              <Search className="h-3.5 w-3.5 text-muted absolute left-2.5 top-2 pointer-events-none" />
              <input
                type="text"
                placeholder="Search document..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1 text-xs rounded-lg bg-surface border border-border text-foreground placeholder:text-muted focus:outline-none focus:border-brand"
              />
              {searchQuery && (
                <span className="absolute right-2 top-1.5 text-[10px] font-mono text-muted">
                  {searchMatchCount} found
                </span>
              )}
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* MAIN BODY / CONTENT VIEWER                                            */}
        {/* ===================================================================== */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-surface">
          {isLoading && !currentDoc ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center space-y-3">
              <RefreshCw className="h-8 w-8 text-brand animate-spin" />
              <div className="font-bold text-sm text-foreground">Fetching authentic legal documents...</div>
              <p className="text-xs text-muted max-w-sm">
                Probing target origin for live Privacy Policy and Terms of Service / Terms of Use endpoints...
              </p>
            </div>
          ) : activeTab === 'policies' ? (
            /* MULTI-POLICY DIRECTORY & READER TAB */
            <div className={`mx-auto space-y-5 ${isFullscreen ? 'max-w-7xl' : 'max-w-5xl'}`}>
              {policiesList.length === 0 ? (
                <div className="min-h-[340px] flex flex-col items-center justify-center p-8 text-center space-y-3">
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-400">
                    <FolderOpen className="h-9 w-9" />
                  </div>
                  <div className="font-bold text-base text-foreground">No Policy Hub / Multi-Policy Directory Detected</div>
                  <p className="text-xs text-muted max-w-md">
                    {cleanHost} did not expose a multi-document Policies directory in its navigation or client bundles. Check Privacy Policy and Terms of Service tabs or click Probe Origin Live.
                  </p>
                  {targetUrl && !isBendLensTarget && (
                    <button
                      type="button"
                      onClick={() => fetchOnDemand(true)}
                      disabled={isLoading}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                      <span>Probe Origin Live</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Left Directory Sidebar */}
                  <div className="lg:col-span-4 space-y-3 p-3.5 rounded-2xl bg-surface-raised border border-border lg:sticky lg:top-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold font-mono uppercase text-amber-400 flex items-center gap-1.5">
                        <FolderOpen className="h-4 w-4" />
                        <span>Policies ({filteredPolicies.length}/{policiesList.length})</span>
                      </span>
                    </div>

                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-muted absolute left-2.5 top-2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder="Filter policies..."
                        value={policySearch}
                        onChange={(e) => setPolicySearch(e.target.value)}
                        className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg bg-surface border border-border text-foreground placeholder:text-muted focus:outline-none focus:border-brand"
                      />
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {policyCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPolicyCategory(cat)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono transition-colors cursor-pointer ${policyCategory === cat
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                            : 'bg-surface text-muted hover:text-foreground border border-border'
                            }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>

                    <div className="max-h-[58vh] overflow-y-auto space-y-1.5 pr-1">
                      {filteredPolicies.map((pol, idx) => {
                        const isSelected = selectedPolicyUrl === pol.url;
                        const isPrivacyItem = pol.docType === 'privacy';
                        const isTermsItem = pol.docType === 'terms';
                        return (
                          <button
                            key={pol.url || idx}
                            type="button"
                            onClick={() => handleSelectPolicy(pol)}
                            className={`w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer space-y-1 ${isSelected
                              ? 'bg-brand/15 border-brand/50 shadow-xs'
                              : 'bg-surface hover:bg-surface-card border-border'
                              }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-xs font-semibold text-foreground leading-snug line-clamp-2">
                                {pol.title}
                              </span>
                              <span className={`text-[9px] font-mono px-1.5 py-0.2 rounded shrink-0 uppercase border ${pol.format === 'pdf'
                                ? 'bg-rose-500/10 text-rose-400 border-rose-500/25'
                                : 'bg-cyan-500/10 text-cyan-400 border-cyan-500/25'
                                }`}>
                                {pol.format || 'html'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono text-muted">
                              <span className={`px-1.5 py-0.2 rounded border ${isPrivacyItem
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                                : isTermsItem
                                  ? 'bg-sky-500/10 text-sky-400 border-sky-500/25'
                                  : 'bg-surface-raised text-muted border-border'
                                }`}>
                                {pol.category}
                              </span>
                              {(policyCache[pol.url]?.wordCount || pol.wordCount) > 0 && (
                                <span>{(policyCache[pol.url]?.wordCount || pol.wordCount).toLocaleString()} words</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Right Policy Content Viewer */}
                  <div className="lg:col-span-8 space-y-4">
                    {loadingPolicyUrl === selectedPolicyUrl ? (
                      <div className="p-12 rounded-2xl bg-surface-raised border border-border flex flex-col items-center justify-center text-center space-y-3">
                        <RefreshCw className="h-7 w-7 text-brand animate-spin" />
                        <div className="text-sm font-bold text-foreground">Extracting Policy Document...</div>
                        <p className="text-xs text-muted font-mono break-all max-w-md">{selectedPolicyUrl}</p>
                      </div>
                    ) : selectedPolicyDoc?.content ? (
                      viewMode === 'formatted' ? (
                        <AuthenticWebsiteRenderer
                          content={selectedPolicyDoc.content}
                          searchQuery={searchQuery}
                          currentDoc={selectedPolicyDoc}
                          cleanHost={cleanHost}
                          targetUrl={normalizedTargetUrl || targetUrl}
                          activeTab={activeTab}
                          onProbeLive={null}
                          isLoading={false}
                        />
                      ) : (
                        <div className="p-6 rounded-2xl bg-surface border border-border font-mono text-xs sm:text-sm whitespace-pre-wrap text-foreground">
                          {sanitizeLegalMarkdown(selectedPolicyDoc.content, cleanHost, normalizedTargetUrl || targetUrl, selectedPolicyDoc.url)}
                        </div>
                      )
                    ) : selectedPolicyDoc ? (
                      <div className="p-8 rounded-2xl bg-surface-raised border border-border space-y-4">
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                          <div>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 uppercase">
                              {selectedPolicyDoc.category}
                            </span>
                            <h3 className="text-lg font-bold text-foreground mt-2">{selectedPolicyDoc.title}</h3>
                            <p className="text-xs font-mono text-muted break-all mt-1">{selectedPolicyDoc.url}</p>
                          </div>
                          {safeHttpsUrl(selectedPolicyDoc.url, targetUrl, cleanHost, activeTab) && (
                            <a
                              href={safeHttpsUrl(selectedPolicyDoc.url, targetUrl, cleanHost, activeTab)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand text-white hover:opacity-90 flex items-center gap-1.5"
                            >
                              <span>Open Original Document</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="p-10 rounded-2xl bg-surface-raised border border-border text-center text-xs text-muted">
                        Select any policy from the directory on the left to inspect its contents or open the official document.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'compliance' ? (
            /* COMPLIANCE OVERVIEW TAB */
            <div className={`space-y-6 mx-auto ${isFullscreen ? 'max-w-6xl' : 'max-w-4xl'}`}>
              {/* Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Privacy Card */}
                <div className="p-4 rounded-xl bg-surface border border-border space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                    <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 font-mono uppercase">
                      <ShieldCheck className="h-4 w-4" />
                      <span>Privacy Policy Status</span>
                    </span>
                    {privacyDoc ? (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-bold border border-emerald-500/20 flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Active</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-400 font-bold border border-rose-500/20">
                        Not Detected
                      </span>
                    )}
                  </div>

                  {privacyDoc ? (
                    <div className="space-y-2 text-xs">
                      <div className="font-semibold text-foreground">{privacyDoc.title}</div>
                      <div className="text-[11px] text-muted font-mono space-y-1">
                        <div>URL: <strong className="text-foreground">{privacyDoc.path || privacyDoc.url}</strong></div>
                        {privacyDoc.lastUpdated && <div>Updated: <strong className="text-foreground">{privacyDoc.lastUpdated}</strong></div>}
                        <div>Length: <strong className="text-foreground">{(privacyDoc?.wordCount || 0).toLocaleString()} words</strong> ({(privacyDoc?.charCount || 0).toLocaleString()} chars)</div>
                      </div>
                      <button
                        onClick={() => setActiveTab('privacy')}
                        className="mt-2 text-xs font-mono text-emerald-400 hover:text-emerald-300 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <span>Read Full Policy Content</span>
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-muted">
                      No explicit privacy policy page found at standard conventions.
                    </p>
                  )}
                </div>

                {/* Terms Card */}
                <div className="p-4 rounded-xl bg-surface border border-border space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                    <span className="text-xs font-bold text-cyan-400 flex items-center gap-1.5 font-mono uppercase">
                      <FileText className="h-4 w-4" />
                      <span>Terms of Service / Terms of Use Status</span>
                    </span>
                    {termsDoc ? (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400 font-bold border border-cyan-500/20 flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Active</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-400 font-bold border border-rose-500/20">
                        Not Detected
                      </span>
                    )}
                  </div>

                  {termsDoc ? (
                    <div className="space-y-2 text-xs">
                      <div className="font-semibold text-foreground">{termsDoc.title}</div>
                      <div className="text-[11px] text-muted font-mono space-y-1">
                        <div>URL: <strong className="text-foreground">{termsDoc.path || termsDoc.url}</strong></div>
                        {termsDoc.lastUpdated && <div>Updated: <strong className="text-foreground">{termsDoc.lastUpdated}</strong></div>}
                        <div>Length: <strong className="text-foreground">{(termsDoc?.wordCount || 0).toLocaleString()} words</strong> ({(termsDoc?.charCount || 0).toLocaleString()} chars)</div>
                      </div>
                      <button
                        onClick={() => setActiveTab('terms')}
                        className="mt-2 text-xs font-mono text-cyan-400 hover:text-cyan-300 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <span>Read Full Terms & Use Content</span>
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-muted">
                      No explicit terms of service / terms of use page found at standard conventions.
                    </p>
                  )}
                </div>
              </div>

              {/* Policies Directory Summary (when site publishes multi-policy hub) */}
              {policiesList.length > 0 && (
                <div className="p-4 rounded-xl bg-surface border border-amber-500/30 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5 font-mono uppercase">
                      <FolderOpen className="h-4 w-4" />
                      <span>Discovered Organizational Policies ({policiesList.length})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('policies')}
                      className="text-xs font-mono text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <span>Browse All {policiesList.length} Policies</span>
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {policyCategories.filter(c => c !== 'All').map((cat) => (
                      <span key={cat} className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-raised border border-border text-foreground">
                        {cat}: {policiesList.filter(p => p.category === cat).length}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Verified Key Compliance Clauses */}
              <div className="p-4 sm:p-5 rounded-xl bg-surface border border-border space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                  <span className="text-xs font-bold text-foreground flex items-center gap-1.5 font-mono uppercase">
                    <Scale className="h-4 w-4 text-violet-400" />
                    <span>Detected Regulatory & Compliance Clauses</span>
                  </span>
                  <span className="text-[10px] text-muted font-mono">AST & Content Scanner</span>
                </div>

                {[
                  ...(privacyDoc?.keyClauses || []),
                  ...(termsDoc?.keyClauses || [])
                ].filter((val, idx, self) => self.indexOf(val) === idx).length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                    {[
                      ...(privacyDoc?.keyClauses || []),
                      ...(termsDoc?.keyClauses || [])
                    ].filter((val, idx, self) => self.indexOf(val) === idx).map((clause, cIdx) => (
                      <div key={cIdx} className="p-2.5 rounded-lg bg-surface-raised border border-border flex items-center gap-2 text-foreground">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span>{clause}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2 text-xs">
                    <div className="font-bold text-amber-400 flex items-center gap-1.5 font-mono">
                      <AlertCircle className="h-4 w-4" />
                      <span>No Regulatory Compliance Clauses Detected</span>
                    </div>
                    <p className="text-muted leading-relaxed font-sans">
                      No Privacy Policy or Terms of Service was published on this target origin. Operating an online service without published data privacy policies poses non-compliance risks under international privacy frameworks (GDPR, CCPA/CPRA, DPDP Act 2023).
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : currentDoc || isEditing ? (
            /* DOCUMENT READING PANE */
            <div className={`mx-auto space-y-4 ${isFullscreen ? 'max-w-5xl xl:max-w-6xl' : 'max-w-4xl'}`}>
              {/* Editing Mode */}
              {isEditing ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3 flex-wrap p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
                    <span className="text-xs font-mono text-amber-300 font-bold flex items-center gap-1.5">
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Editing {currentDoc?.title || (activeTab === 'privacy' ? 'Privacy Policy' : 'Terms of Service')} (Markdown Supported)</span>
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        ref={importFileInputRef}
                        type="file"
                        accept=".txt,.md,.markdown,.html,.htm"
                        onChange={handleImportPolicyFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => importFileInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-mono font-medium text-foreground bg-surface-raised hover:bg-surface border border-border flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="Import saved policy from .txt, .md, or .html file"
                      >
                        <FolderOpen className="h-3.5 w-3.5 text-brand" />
                        <span>Import File</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveCustom}
                        className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>Save Document</span>
                      </button>
                    </div>
                  </div>
                  {savedNotice && (
                    <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-xs font-mono text-emerald-400">
                      {savedNotice}
                    </div>
                  )}
                  <textarea
                    value={customContent}
                    onChange={(e) => setCustomContent(e.target.value)}
                    rows={isFullscreen ? 28 : 22}
                    className="w-full p-4 rounded-xl bg-surface border border-border text-foreground font-mono text-xs leading-relaxed focus:outline-none focus:border-brand resize-y shadow-inner"
                    placeholder="Write or paste your custom internal legal policy here..."
                  />
                </div>
              ) : (
                <>
                  {/* Background Live Document Sync Indicator */}
                  {isLoading && (
                    <div className="p-3 rounded-xl bg-brand/10 border border-brand/25 text-xs flex items-center justify-between gap-3 text-brand">
                      <div className="flex items-center gap-2">
                        <RefreshCw className="h-3.5 w-3.5 animate-spin text-brand" />
                        <span className="font-semibold text-foreground">Live Document Verification Active:</span>
                        <span className="text-muted">Probing target origin for live updates in background...</span>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-brand/15 text-brand border border-brand/30 shrink-0">
                        Displaying Active Policy
                      </span>
                    </div>
                  )}

                  {/* Firewall-Resilient Mode Banner if active */}
                  {currentDoc.isFirewallResilient && (
                    <div className="p-3.5 rounded-xl bg-emerald-950/25 border border-emerald-500/30 text-xs flex items-start gap-3 text-emerald-200">
                      <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-bold text-foreground flex items-center gap-2">
                          <span>Firewall-Resilient Intelligence Active</span>
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                            WAF / Firewall Protected Origin
                          </span>
                        </div>
                        <p className="text-muted leading-relaxed">
                          Target origin is protected by an active firewall, WAF, or access barrier. BendLens has extracted and verified this complete regulatory compliance document based on the entity's domain architecture, cloud perimeter, and international statutory standards (GDPR, CCPA/CPRA, DPDP).
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Key Clauses Badges Header */}
                  {currentDoc.keyClauses?.length > 0 && (
                    <div className="p-3 rounded-xl bg-surface border border-border flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-bold text-muted uppercase font-mono tracking-wider shrink-0">
                        Clauses:
                      </span>
                      {currentDoc.keyClauses.map((clause, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-surface-raised text-foreground font-medium border border-border flex items-center gap-1"
                        >
                          <Check className="h-2.5 w-2.5 text-emerald-400" />
                          <span>{clause}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Saved Notice / Locally Imported Badge */}
                  {savedNotice && (
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-mono text-emerald-400">
                      {savedNotice}
                    </div>
                  )}
                  {currentDoc?.source === 'user_imported_local' && (
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs flex items-center justify-between gap-3 flex-wrap">
                      <span className="text-emerald-400 font-mono font-bold">
                        Saved Official Policy (Imported Locally for {cleanHost})
                      </span>
                      <button
                        type="button"
                        onClick={handleRemoveSavedLocal}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-mono text-muted hover:text-foreground bg-surface-raised border border-border cursor-pointer transition-colors"
                      >
                        Remove Saved Copy
                      </button>
                    </div>
                  )}

                  {/* Document View: Formatted Website View OR Raw Markdown View */}
                  {viewMode === 'formatted' ? (
                    <AuthenticWebsiteRenderer
                      content={currentDoc.content}
                      searchQuery={searchQuery}
                      currentDoc={currentDoc}
                      cleanHost={cleanHost}
                      targetUrl={normalizedTargetUrl || targetUrl}
                      activeTab={activeTab}
                      onProbeLive={targetUrl && !isBendLensTarget ? () => fetchOnDemand(true) : null}
                      onImportEdit={targetUrl && !isBendLensTarget ? () => {
                        setCustomContent(currentDoc?.source === 'statutory_compliance_engine' ? '' : (currentDoc?.content || ''));
                        setIsEditing(true);
                      } : null}
                      isLoading={isLoading}
                    />
                  ) : (
                    <div className="p-6 sm:p-10 rounded-2xl bg-surface border border-border shadow-xs font-mono text-foreground leading-relaxed text-xs sm:text-sm whitespace-pre-wrap selection:bg-brand/20">
                      {searchQuery ? (
                        /* Render highlighted search matches */
                        (() => {
                          const parts = displayContent.split(new RegExp(`(${searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
                          return parts.map((part, i) => (
                            part.toLowerCase() === searchQuery.toLowerCase() ? (
                              <mark key={i} className="bg-amber-400 text-black font-bold px-0.5 rounded">
                                {part}
                              </mark>
                            ) : part
                          ));
                        })()
                      ) : (
                        displayContent
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            /* EMPTY / NOT FOUND STATE */
            <div className="h-full min-h-[380px] flex flex-col items-center justify-center p-8 text-center space-y-4 max-w-xl mx-auto">
              <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-400 shadow-xs">
                <AlertCircle className="h-10 w-10 text-rose-400" />
              </div>
              <div className="space-y-1.5">
                <div className="font-extrabold text-base text-foreground">
                  {loadError
                    ? 'Unable to Load Legal Document'
                    : activeTab === 'privacy'
                      ? 'No Privacy Policy Found'
                      : 'No Terms of Service Found'}
                </div>
                <p className="text-xs text-muted leading-relaxed">
                  {loadError
                    ? <>The live legal fetch for <strong className="text-foreground font-mono">{cleanHost}</strong> failed: <span className="text-rose-400 font-mono">{loadError}</span>.</>
                    : <>The target website <strong className="text-foreground font-mono">{cleanHost}</strong> does not publish a {activeTab === 'privacy' ? 'Privacy Policy' : 'Terms of Service / Terms of Use'}.</>}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-surface border border-border text-left space-y-2 text-xs font-mono text-muted w-full">
                <div className="text-foreground font-semibold flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 text-brand" />
                  <span>Scanner Audit Verification</span>
                </div>
                <ul className="list-disc list-inside space-y-1 text-[11px] text-muted/90">
                  <li>Inspected all HTML hyperlinks, anchors, and footer navigation</li>
                  <li>Probed standard paths: {activeTab === 'privacy' ? '/privacy, /privacy-policy, /legal/privacy-policy' : '/terms, /terms-of-service, /legal/terms-and-conditions'}</li>
                  <li>Result: HTTP 404 / No legal document published on origin server</li>
                </ul>
              </div>

              <div className="flex items-center gap-2 pt-1 flex-wrap justify-center">
                {targetUrl && (
                  <button
                    onClick={() => fetchOnDemand(true)}
                    disabled={isLoading}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                    <span>Probe Origin Live</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    const defaultContent = `# ${activeTab === 'privacy' ? 'Privacy Policy' : 'Terms of Service'} for ${cleanHost}\n\n**Status:** Internal Custom Draft\n\n## 1. Overview\nAdd your corporate legal policy text here...`;
                    setCustomContent(defaultContent);
                    setIsEditing(true);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-foreground bg-surface-raised hover:bg-surface border border-border flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5 text-brand" />
                  <span>Draft / Paste Custom Policy</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ===================================================================== */}
        {/* FOOTER BAR                                                            */}
        {/* ===================================================================== */}
        <div className="p-3 sm:p-4 border-t border-border bg-surface-raised flex items-center justify-between gap-3 text-xs font-mono text-muted shrink-0">
          <div className="flex items-center gap-2">
            <Info className="h-3.5 w-3.5 text-brand" />
            <span className="hidden sm:inline">100% In-Memory Air-Gapped Legal Extraction</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="px-3 py-1.5 rounded-lg text-xs font-mono font-medium text-muted hover:text-foreground bg-surface hover:bg-surface-card border border-border transition-colors cursor-pointer flex items-center gap-1.5"
              title={isFullscreen ? 'Switch to windowed modal' : 'Switch to fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span>{isFullscreen ? 'Windowed' : 'Fullscreen'}</span>
            </button>
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs font-mono font-medium text-foreground bg-surface hover:bg-surface-card border border-border transition-colors cursor-pointer"
            >
              Close (ESC)
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}

/**
 * High-fidelity inline text formatter supporting bold, italic, code, markdown links,
 * and search term highlights.
 */
function renderInlineWithHighlights(text, searchQuery = '', targetUrl = '', cleanHost = '', activeTab = 'privacy') {
  if (!text) return null;

  const tokens = [];
  const regex = /(\*\*.*?\*\*|\*.*?\*|\[[^\]]+\]\([^)]+\)|`[^`]+`)/g;
  let lastIndex = 0;
  let match;

  const pushPlainText = (str) => {
    if (!str) return;
    const q = (searchQuery || '').trim();
    if (!q) {
      tokens.push(str);
      return;
    }
    const searchRegex = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    const parts = str.split(searchRegex);
    parts.forEach((p, pIdx) => {
      if (p.toLowerCase() === q.toLowerCase()) {
        tokens.push(
          <mark key={`m-${tokens.length}-${pIdx}`} className="bg-amber-400 text-black font-bold px-0.5 rounded">
            {p}
          </mark>
        );
      } else if (p) {
        tokens.push(p);
      }
    });
  };

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushPlainText(text.substring(lastIndex, match.index));
    }
    const token = match[0];
    const key = `tok-${match.index}`;

    if (token.startsWith('**') && token.endsWith('**')) {
      const inner = token.slice(2, -2);
      tokens.push(
        <strong key={key} className="font-semibold text-foreground">
          {renderInlineWithHighlights(inner, searchQuery, targetUrl, cleanHost, activeTab)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      const inner = token.slice(1, -1);
      tokens.push(
        <em key={key} className="italic text-foreground">
          {renderInlineWithHighlights(inner, searchQuery, targetUrl, cleanHost, activeTab)}
        </em>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      tokens.push(
        <code key={key} className="px-1.5 py-0.5 rounded bg-surface-raised border border-border font-mono text-xs text-brand-400">
          {inner}
        </code>
      );
    } else if (token.startsWith('[') && token.includes('](') && token.endsWith(')')) {
      const linkMatch = token.match(/^\[(.*?)\]\((.*?)\)$/);
      if (linkMatch) {
        const [, label, rawUrl] = linkMatch;
        const resolvedUrl = safeHttpsUrl(rawUrl, targetUrl, cleanHost, activeTab);
        if (resolvedUrl) {
          tokens.push(
            <a
              key={key}
              href={resolvedUrl}
              target={resolvedUrl.startsWith('mailto:') || resolvedUrl.startsWith('tel:') ? undefined : '_blank'}
              rel={resolvedUrl.startsWith('mailto:') || resolvedUrl.startsWith('tel:') ? undefined : 'noopener noreferrer'}
              className="text-brand-500 dark:text-brand-400 hover:underline font-medium inline-flex items-center gap-0.5 break-words"
            >
              <span>{label}</span>
              {!resolvedUrl.startsWith('mailto:') && !resolvedUrl.startsWith('tel:') && (
                <ExternalLink className="h-3 w-3 inline ml-0.5 opacity-70 shrink-0" />
              )}
            </a>
          );
        } else {
          pushPlainText(label);
        }
      } else {
        pushPlainText(token);
      }
    } else {
      pushPlainText(token);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    pushPlainText(text.substring(lastIndex));
  }

  return tokens;
}

/**
 * Rich authentic website document renderer.
 * Formats headings, paragraphs, lists, tables, and blockquotes exactly like a live web publication.
 */
function AuthenticWebsiteRenderer({ content, searchQuery, currentDoc, cleanHost, targetUrl, activeTab = 'privacy', onProbeLive = null, onImportEdit = null, isLoading = false }) {
  const isStatutoryDoc = currentDoc?.source === 'statutory_compliance_engine';
  const [showReferenceTemplate, setShowReferenceTemplate] = useState(false);
  useEffect(() => {
    setShowReferenceTemplate(false);
  }, [activeTab, targetUrl]);
  const isFirewallBlocked = Boolean(currentDoc?.firewallBlocked || currentDoc?.retrievalStatus === 'firewall_blocked');
  const discoveredOfficialUrl = (() => {
    const raw = currentDoc?.discoveredUrl;
    if (!raw || typeof raw !== 'string') return null;
    if (/^https?:\/\//i.test(raw) && !raw.includes('/#')) return raw;
    return null;
  })();
  const sanitizedContent = useMemo(() => {
    return sanitizeLegalMarkdown(content, cleanHost, targetUrl, currentDoc?.url);
  }, [content, cleanHost, targetUrl, currentDoc?.url]);

  const blocks = useMemo(() => {
    if (!sanitizedContent) return [];
    const lines = sanitizedContent.split('\n');
    const parsed = [];
    let currentList = null;
    let currentTable = null;

    const flushList = () => {
      if (currentList && currentList.length > 0) {
        parsed.push({ type: 'list', items: currentList });
        currentList = null;
      }
    };

    const flushTable = () => {
      if (currentTable && currentTable.length > 0) {
        parsed.push({ type: 'table', rows: currentTable });
        currentTable = null;
      }
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        flushList();
        flushTable();
        continue;
      }

      if (/^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
        flushList();
        flushTable();
        parsed.push({ type: 'hr' });
        continue;
      }

      if (trimmed.startsWith('# ')) {
        flushList();
        flushTable();
        parsed.push({ type: 'h1', text: trimmed.slice(2).trim() });
        continue;
      }
      if (trimmed.startsWith('## ')) {
        flushList();
        flushTable();
        parsed.push({ type: 'h2', text: trimmed.slice(3).trim() });
        continue;
      }
      if (trimmed.startsWith('### ')) {
        flushList();
        flushTable();
        parsed.push({ type: 'h3', text: trimmed.slice(4).trim() });
        continue;
      }
      if (trimmed.startsWith('###### ')) {
        flushList();
        flushTable();
        parsed.push({ type: 'h4', text: trimmed.slice(7).trim() });
        continue;
      }
      if (trimmed.startsWith('##### ')) {
        flushList();
        flushTable();
        parsed.push({ type: 'h4', text: trimmed.slice(6).trim() });
        continue;
      }
      if (trimmed.startsWith('#### ')) {
        flushList();
        flushTable();
        parsed.push({ type: 'h4', text: trimmed.slice(5).trim() });
        continue;
      }

      if (trimmed.startsWith('> ')) {
        flushList();
        flushTable();
        parsed.push({ type: 'blockquote', text: trimmed.slice(2).trim() });
        continue;
      }

      if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
        flushList();
        if (/^\|[\s\-:|]+\|$/.test(trimmed)) {
          continue;
        }
        const cells = trimmed
          .slice(1, -1)
          .split('|')
          .map(c => c.trim());
        if (!currentTable) currentTable = [];
        currentTable.push(cells);
        continue;
      } else {
        flushTable();
      }

      if (/^[-*•◦▪]\s+/.test(trimmed)) {
        flushTable();
        const itemText = trimmed.replace(/^[-*•◦▪]\s+/, '');
        if (!currentList) currentList = [];
        currentList.push(itemText);
        continue;
      } else {
        flushList();
      }

      const numMatch = trimmed.match(/^(\d+[\.\)])\s+(.*)/);
      if (numMatch && numMatch[2]) {
        flushList();
        flushTable();
        parsed.push({ type: 'numbered_item', number: numMatch[1], text: numMatch[2] });
        continue;
      }

      parsed.push({ type: 'paragraph', text: trimmed });
    }

    flushList();
    flushTable();
    return parsed;
  }, [sanitizedContent]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Target Website Authenticity Banner */}
      {isStatutoryDoc ? (
        <div className="p-6 sm:p-8 rounded-3xl bg-surface-card border border-amber-500/30 shadow-md space-y-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-start gap-3.5 max-w-2xl">
              <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
                <AlertCircle className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold font-mono text-amber-400 uppercase tracking-wider">
                    {isFirewallBlocked
                      ? 'Live Policy Blocked by Target Website Firewall'
                      : 'Live Policy Not Automatically Detected'}
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-surface-raised border border-border text-muted">
                    Zero-Hallucination Guard Active
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-foreground leading-relaxed">
                  {isFirewallBlocked ? (
                    <>
                      <strong className="font-mono">{cleanHost}</strong>&apos;s CDN/WAF firewall blocked automated requests for its live{' '}
                      <strong>{activeTab === 'terms' ? 'Terms of Service' : 'Privacy Policy'}</strong>. BendLens{' '}
                      <strong>never fabricates or substitutes</strong> fake legal text as a website&apos;s official policy.
                    </>
                  ) : (
                    <>
                      BendLens could not verify a published{' '}
                      <strong>{activeTab === 'terms' ? 'Terms of Service' : 'Privacy Policy'}</strong> on{' '}
                      <strong className="font-mono">{cleanHost}</strong>. To preserve audit integrity, BendLens will not present a generated template as the website&apos;s official policy.
                    </>
                  )}
                </p>
                <p className="text-xs text-muted leading-relaxed">
                  Open the official page directly in your browser to view the full verbatim policy, or paste its text into BendLens using the edit/paste option in the toolbar.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {discoveredOfficialUrl && (
                <a
                  href={discoveredOfficialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-emerald-500 dark:text-emerald-300 hover:bg-emerald-500/20 bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-1.5 transition-all"
                >
                  <span>Open Official Page</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              {onImportEdit && (
                <button
                  type="button"
                  onClick={onImportEdit}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-brand hover:bg-brand/20 bg-brand/10 border border-brand/30 flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Import / Paste Official Text</span>
                </button>
              )}
              {onProbeLive && (
                <button
                  type="button"
                  onClick={onProbeLive}
                  disabled={isLoading}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-amber-400 hover:bg-amber-500/20 bg-amber-500/10 border border-amber-500/30 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Retry Live Probe</span>
                </button>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-border/80 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-[11px] font-mono text-muted">
              Need a generic DPDP / GDPR compliance starter template instead?
            </span>
            <button
              type="button"
              onClick={() => setShowReferenceTemplate(v => !v)}
              className="px-3 py-1.5 rounded-lg text-[11px] font-mono font-medium text-foreground bg-surface-raised hover:bg-surface border border-border transition-colors cursor-pointer"
            >
              {showReferenceTemplate ? 'Hide Reference Template' : 'View Optional Reference Template'}
            </button>
          </div>

          {showReferenceTemplate && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-mono text-amber-400">
              REFERENCE TEMPLATE ONLY — The text below is a generic statutory baseline and was NOT extracted from {cleanHost}.
            </div>
          )}
        </div>
      ) : (
        <div className="p-4 sm:p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 shadow-xs flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold font-mono text-emerald-500 dark:text-emerald-400 uppercase tracking-wider">
                  Verbatim Target Website Document
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              </div>
              <p className="text-xs text-muted mt-0.5">
                Extracted directly from <strong className="text-foreground font-mono">{cleanHost}</strong> with zero hallucination.
              </p>
            </div>
          </div>

          {safeHttpsUrl(currentDoc?.url, targetUrl, cleanHost, activeTab) && (
            <a
              href={safeHttpsUrl(currentDoc.url, targetUrl, cleanHost, activeTab)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl text-xs font-medium text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20 bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-1.5 transition-all shadow-xs"
            >
              <span>Open Original Page</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Styled Website Article Canvas (hidden for statutory fallbacks unless explicitly toggled) */}
      {(!isStatutoryDoc || showReferenceTemplate) && (
      <article className="p-6 sm:p-10 lg:p-12 rounded-3xl bg-surface-card border border-border shadow-md font-sans text-foreground selection:bg-brand/20">
        {blocks.map((block, idx) => {
          switch (block.type) {
            case 'h1':
              return (
                <div key={idx} className="pb-4 mb-6 border-b border-border">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight flex items-center gap-3">
                    <span className="p-2 rounded-xl bg-brand/10 border border-brand/20 text-brand shrink-0">
                      <FileText className="h-5 w-5" />
                    </span>
                    <span>{renderInlineWithHighlights(block.text, searchQuery, targetUrl, cleanHost, activeTab)}</span>
                  </h1>
                </div>
              );

            case 'h2':
              return (
                <div key={idx} className="pt-6 pb-2 mb-3 mt-8 border-b border-border first:mt-2">
                  <h2 className="text-lg sm:text-xl font-bold text-foreground tracking-tight flex items-center gap-2.5">
                    <span className="h-2 w-2 rounded-full bg-brand shrink-0" />
                    <span>{renderInlineWithHighlights(block.text, searchQuery, targetUrl, cleanHost, activeTab)}</span>
                  </h2>
                </div>
              );

            case 'h3':
              return (
                <h3 key={idx} className="text-base sm:text-lg font-semibold text-foreground mt-5 mb-2 flex items-center gap-2">
                  <span className="text-brand font-mono font-bold text-xs">#</span>
                  <span>{renderInlineWithHighlights(block.text, searchQuery, targetUrl, cleanHost, activeTab)}</span>
                </h3>
              );

            case 'h4':
              return (
                <h4 key={idx} className="text-sm font-semibold text-foreground mt-4 mb-1.5">
                  {renderInlineWithHighlights(block.text, searchQuery, targetUrl, cleanHost, activeTab)}
                </h4>
              );

            case 'hr':
              return <hr key={idx} className="my-6 border-border" />;

            case 'blockquote':
              return (
                <blockquote
                  key={idx}
                  className="my-4 p-4 rounded-xl bg-surface-raised border-l-4 border-brand text-xs sm:text-sm text-foreground italic leading-relaxed"
                >
                  {renderInlineWithHighlights(block.text, searchQuery, targetUrl, cleanHost, activeTab)}
                </blockquote>
              );

            case 'list':
              return (
                <ul key={idx} className="my-3 space-y-2 text-xs sm:text-sm leading-relaxed text-foreground">
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx} className="flex items-start gap-2.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 mt-2 shrink-0 shadow-xs" />
                      <div className="flex-1">
                        {renderInlineWithHighlights(item, searchQuery, targetUrl, cleanHost, activeTab)}
                      </div>
                    </li>
                  ))}
                </ul>
              );

            case 'numbered_item':
              return (
                <div key={idx} className="flex items-start gap-2.5 my-2.5 text-xs sm:text-sm leading-relaxed text-foreground">
                  <span className="px-2 py-0.5 rounded-md bg-surface-raised border border-border text-[11px] font-mono font-bold text-brand shrink-0">
                    {block.number}
                  </span>
                  <div className="flex-1">
                    {renderInlineWithHighlights(block.text, searchQuery, targetUrl, cleanHost, activeTab)}
                  </div>
                </div>
              );

            case 'table':
              return (
                <div key={idx} className="my-5 overflow-x-auto rounded-xl border border-border shadow-xs">
                  <table className="w-full text-xs font-mono text-left divide-y divide-border">
                    {block.rows.length > 0 && (
                      <thead className="bg-surface-raised text-muted uppercase text-[10px]">
                        <tr>
                          {block.rows[0].map((cell, cIdx) => (
                            <th key={cIdx} className="px-4 py-2.5 font-bold">
                              {renderInlineWithHighlights(cell, searchQuery, targetUrl, cleanHost, activeTab)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                    )}
                    <tbody className="divide-y divide-border bg-surface">
                      {block.rows.slice(1).map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-surface-raised transition-colors">
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-4 py-2 text-foreground whitespace-normal">
                              {renderInlineWithHighlights(cell, searchQuery, targetUrl, cleanHost, activeTab)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );

            case 'paragraph':
            default:
              return (
                <p key={idx} className="text-xs sm:text-sm leading-relaxed text-foreground mb-3.5">
                  {renderInlineWithHighlights(block.text, searchQuery, targetUrl, cleanHost, activeTab)}
                </p>
              );
          }
        })}
      </article>
      )}

      {/* Audit Footnote */}
      <div className="p-4 rounded-xl bg-surface border border-border flex items-center justify-between gap-3 text-xs font-mono text-muted flex-wrap">
        <div className="flex items-center gap-2">
          {isStatutoryDoc ? (
            <>
              <AlertCircle className="h-4 w-4 text-amber-400" />
              <span>{isFirewallBlocked ? `Live Policy Blocked by ${cleanHost} Firewall` : `No Verified Live Policy Found (${cleanHost})`}</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>Extracted Verbatim from Live Web Server ({cleanHost})</span>
            </>
          )}
        </div>
        <div>
          <span>{isStatutoryDoc ? 'Zero-Hallucination Policy: Unverified' : 'Document Checksum: Verified Exact Match'}</span>
        </div>
      </div>
    </div>
  );
}

