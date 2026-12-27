'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import Logo from '@/components/Logo';
import ThemeToggle from '@/components/ThemeToggle';
import { openAndPrintSitemapPdf } from '@/lib/sitemapPdfGenerator';
import {
  Globe, Search, ArrowLeft, Download, Copy, Check, RefreshCw,
  ExternalLink, FolderTree, Table2, FileCode, AlertCircle,
  CheckCircle2, Info, ChevronRight, ChevronDown,
  X, Link2, Layers, Clock, FileText, Folder, FolderOpen, StopCircle, UploadCloud, ShieldCheck, Printer
} from 'lucide-react';

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeXmlClient(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(str) {
  const s = String(str ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const INITIAL_FOLDER_CHILDREN_LIMIT = 150;

/**
 * Splits a list of URL entries at a given folder depth into direct child folders
 * (each keeping its own URL array for instant O(bucket) drill-down) and direct leaf URLs.
 * Zero node cap — handles 180,000+ or 1,000,000+ URLs smoothly on demand.
 */
function bucketUrlsAtDepth(urls, depth) {
  const folderMap = new Map();
  const leaves = [];

  for (let i = 0; i < urls.length; i++) {
    const u = urls[i];
    const p = u.path || '/';
    const segments = p.split('/').filter(Boolean);

    if (segments.length <= depth) {
      leaves.push(u);
      continue;
    }

    const seg = segments[depth];
    let entry = folderMap.get(seg);
    if (!entry) {
      const folderPath = depth === 0 ? `/${seg}` : '/' + segments.slice(0, depth + 1).join('/');
      entry = { name: seg, path: folderPath, urls: [], directUrl: null };
      folderMap.set(seg, entry);
    }
    entry.urls.push(u);
    if (segments.length === depth + 1 && !entry.directUrl) {
      entry.directUrl = u;
    }
  }

  const folders = Array.from(folderMap.values()).sort(
    (a, b) => b.urls.length - a.urls.length || a.name.localeCompare(b.name)
  );
  return { folders, leaves };
}

function LazyTreeBranch({ name, path, urls, depth, directUrl, expandedMap, limitsMap, onToggle, onShowMore, onCopy, copiedUrl }) {
  const isExpanded = depth === 0 || Boolean(expandedMap[path]);

  // Compute direct child folders & leaves strictly on demand when expanded
  const { folders, leaves } = useMemo(() => {
    if (!isExpanded) return { folders: [], leaves: [] };
    return bucketUrlsAtDepth(urls, depth);
  }, [isExpanded, urls, depth]);

  const totalDirect = folders.length + leaves.length;
  const visibleLimit = limitsMap[path] || INITIAL_FOLDER_CHILDREN_LIMIT;
  const visibleFolders = folders.slice(0, visibleLimit);
  const remainingForLeaves = Math.max(0, visibleLimit - visibleFolders.length);
  const visibleLeaves = leaves.slice(0, remainingForLeaves);
  const hasMore = totalDirect > visibleLimit;

  return (
    <div>
      <div
        className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg hover:bg-surface-subtle transition-colors group"
        style={{ paddingLeft: `${Math.min(depth, 10) * 18 + 8}px` }}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onToggle(path)}
            className="p-0.5 rounded text-muted hover:text-foreground shrink-0"
            aria-label={isExpanded ? 'Collapse folder' : 'Expand folder'}
          >
            {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>

          {isExpanded ? (
            <FolderOpen className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          ) : (
            <Folder className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
          )}

          <button
            type="button"
            onClick={() => onToggle(path)}
            className="font-mono text-xs text-foreground truncate hover:text-brand transition-colors text-left"
            title={directUrl?.loc || path}
          >
            {depth === 0 ? '/' : name}
          </button>

          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-surface-raised border border-border text-muted shrink-0">
            {urls.length.toLocaleString()}
          </span>

          {directUrl?.lastmod && (
            <span className="hidden md:inline text-[10px] font-mono text-muted shrink-0">
              {directUrl.lastmod}
            </span>
          )}
        </div>

        {directUrl?.loc && (
          <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 shrink-0">
            <button
              type="button"
              onClick={() => onCopy(directUrl.loc)}
              className="p-1 rounded hover:bg-surface-raised text-muted hover:text-foreground transition-colors"
              title="Copy URL"
            >
              {copiedUrl === directUrl.loc ? (
                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
            <a
              href={directUrl.loc}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1 rounded hover:bg-surface-raised text-muted hover:text-brand transition-colors"
              title="Open URL in new tab"
            >
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}
      </div>

      {isExpanded && (
        <div>
          {visibleFolders.map((folder) => {
            // If folder contains only a single exact leaf URL matching the folder itself, render compactly
            if (folder.urls.length === 1 && folder.directUrl) {
              const u = folder.directUrl;
              return (
                <div
                  key={folder.path}
                  className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg hover:bg-surface-subtle transition-colors group"
                  style={{ paddingLeft: `${Math.min(depth + 1, 10) * 18 + 8}px` }}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="w-4 shrink-0" />
                    <FileText className="h-3.5 w-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                    <a
                      href={u.loc}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-xs text-foreground truncate hover:text-brand transition-colors"
                      title={u.loc}
                    >
                      {folder.name}
                    </a>
                    {u.lastmod && (
                      <span className="hidden md:inline text-[10px] font-mono text-muted shrink-0">
                        {u.lastmod}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 shrink-0">
                    <button
                      type="button"
                      onClick={() => onCopy(u.loc)}
                      className="p-1 rounded hover:bg-surface-raised text-muted hover:text-foreground transition-colors"
                      title="Copy URL"
                    >
                      {copiedUrl === u.loc ? (
                        <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                    <a
                      href={u.loc}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1 rounded hover:bg-surface-raised text-muted hover:text-brand transition-colors"
                      title="Open URL in new tab"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              );
            }

            return (
              <LazyTreeBranch
                key={folder.path}
                name={folder.name}
                path={folder.path}
                urls={folder.urls}
                depth={depth + 1}
                directUrl={folder.directUrl}
                expandedMap={expandedMap}
                limitsMap={limitsMap}
                onToggle={onToggle}
                onShowMore={onShowMore}
                onCopy={onCopy}
                copiedUrl={copiedUrl}
              />
            );
          })}

          {visibleLeaves.map((u) => (
            <div
              key={`${path}::${u.loc}`}
              className="flex items-center justify-between gap-2 py-1.5 px-2 rounded-lg hover:bg-surface-subtle transition-colors group"
              style={{ paddingLeft: `${Math.min(depth + 1, 10) * 18 + 8}px` }}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="w-4 shrink-0" />
                <FileText className="h-3.5 w-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                <a
                  href={u.loc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-xs text-foreground truncate hover:text-brand transition-colors"
                  title={u.loc}
                >
                  {u.path || '/'}
                </a>
                {u.lastmod && (
                  <span className="hidden md:inline text-[10px] font-mono text-muted shrink-0">
                    {u.lastmod}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 shrink-0">
                <button
                  type="button"
                  onClick={() => onCopy(u.loc)}
                  className="p-1 rounded hover:bg-surface-raised text-muted hover:text-foreground transition-colors"
                  title="Copy URL"
                >
                  {copiedUrl === u.loc ? (
                    <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                </button>
                <a
                  href={u.loc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1 rounded hover:bg-surface-raised text-muted hover:text-brand transition-colors"
                  title="Open URL in new tab"
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ))}

          {hasMore && (
            <div
              className="flex items-center gap-2 py-1.5 px-2 text-[11px] text-muted"
              style={{ paddingLeft: `${Math.min(depth + 1, 10) * 18 + 26}px` }}
            >
              <span>
                Showing {visibleLimit.toLocaleString()} of {totalDirect.toLocaleString()} items in <code className="font-mono">{path}</code>
              </span>
              <button
                type="button"
                onClick={() => onShowMore(path, visibleLimit + 300)}
                className="text-indigo-700 dark:text-indigo-400 font-semibold hover:underline"
              >
                Show 300 more
              </button>
              <button
                type="button"
                onClick={() => onShowMore(path, totalDirect)}
                className="text-foreground font-semibold hover:underline"
              >
                Show all
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function SitemapExplorerPage() {
  const [theme, setTheme] = useState('dark');
  const [inputMode, setInputMode] = useState('url'); // 'url' | 'har'
  const [targetUrl, setTargetUrl] = useState('');
  const [harFile, setHarFile] = useState(null);
  const [includeCapturedHtmlLinks, setIncludeCapturedHtmlLinks] = useState(true);
  const [isDraggingHar, setIsDraggingHar] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [liveProgress, setLiveProgress] = useState(null);

  // View & Filter state
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'tree' | 'sources'
  const [searchQuery, setSearchQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [routeKindFilter, setRouteKindFilter] = useState('ALL'); // 'ALL' | 'STATIC' | 'DYNAMIC'
  const [sortBy, setSortBy] = useState('loc'); // 'loc' | 'lastmod' | 'priority' | 'depth'
  const [sortDir, setSortDir] = useState('asc');
  const [displayLimit, setDisplayLimit] = useState(100);
  const [copiedUrl, setCopiedUrl] = useState(null);
  const [copiedBulk, setCopiedBulk] = useState(false);
  const [expandedMap, setExpandedMap] = useState({});
  const [treeLimitsMap, setTreeLimitsMap] = useState({});

  const abortRef = useRef(null);
  const harInputRef = useRef(null);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem('bendlens-theme') || 'dark';
      setTheme(savedTheme);
      if (savedTheme === 'light') {
        document.documentElement.classList.remove('dark');
      } else {
        document.documentElement.classList.add('dark');
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!isLoading) return undefined;
    const started = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(((Date.now() - started) / 1000).toFixed(1));
    }, 100);
    return () => clearInterval(timer);
  }, [isLoading]);

  const toggleTheme = (next) => {
    const resolved = next || (theme === 'dark' ? 'light' : 'dark');
    setTheme(resolved);
    try {
      localStorage.setItem('bendlens-theme', resolved);
      if (resolved === 'light') document.documentElement.classList.remove('dark');
      else document.documentElement.classList.add('dark');
    } catch {}
  };

  const handleFetch = async (e) => {
    if (e) e.preventDefault();
    const cleaned = targetUrl.trim();
    if (!cleaned) {
      setError('Please enter a website or sitemap URL.');
      return;
    }

    if (abortRef.current) {
      try { abortRef.current.abort(); } catch {}
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError('');
    setElapsedSec(0);
    setLiveProgress(null);
    setResult(null);
    setSectionFilter('ALL');
    setSourceFilter('ALL');
    setRouteKindFilter('ALL');
    setSearchQuery('');
    setDisplayLimit(100);
    setExpandedMap({});
    setTreeLimitsMap({});

    try {
      const res = await fetch('/api/sitemap', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/x-ndjson, application/json'
        },
        signal: controller.signal,
        body: JSON.stringify({
          url: cleaned,
          stream: true
        })
      });

      const contentType = String(res.headers.get('content-type') || '').toLowerCase();

      if (res.ok && contentType.includes('application/x-ndjson') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let metaObj = null;
        let streamedUrls = [];
        let streamError = null;

        const processLine = (line) => {
          const trimmed = line.trim();
          if (!trimmed) return;
          let evt;
          try { evt = JSON.parse(trimmed); } catch { return; }
          if (evt.type === 'progress') {
            setLiveProgress(evt);
          } else if (evt.type === 'meta') {
            metaObj = evt.data || null;
          } else if (evt.type === 'urls' && Array.isArray(evt.items)) {
            for (let k = 0; k < evt.items.length; k++) {
              streamedUrls.push(evt.items[k]);
            }
          } else if (evt.type === 'error') {
            streamError = evt.error || 'Failed to fetch sitemap.';
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nlIdx;
          while ((nlIdx = buffer.indexOf('\n')) !== -1) {
            processLine(buffer.slice(0, nlIdx));
            buffer = buffer.slice(nlIdx + 1);
          }
        }
        if (buffer.trim()) processLine(buffer);

        if (streamError && !metaObj) {
          setError(streamError);
        } else if (metaObj) {
          const assembled = { ...metaObj, urls: streamedUrls };
          setResult(assembled);
          if (assembled.status === 'failed' && assembled.error) {
            setError(assembled.error);
          }
          const initialExpanded = {};
          (assembled.tree?.children || []).slice(0, 8).forEach((child) => {
            initialExpanded[child.path] = true;
          });
          setExpandedMap(initialExpanded);
        } else {
          setError('No sitemap response received.');
        }
      } else {
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || (!payload.success && !payload.data)) {
          setError(payload.error || `Failed to fetch sitemap (HTTP ${res.status}).`);
          if (payload.data) setResult(payload.data);
        } else {
          setResult(payload.data);
          const initialExpanded = {};
          (payload.data?.tree?.children || []).slice(0, 8).forEach((child) => {
            initialExpanded[child.path] = true;
          });
          setExpandedMap(initialExpanded);
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        setError('Sitemap fetch cancelled.');
      } else {
        setError(err?.message || 'Network error while fetching sitemap.');
      }
    } finally {
      setIsLoading(false);
      setLiveProgress(null);
    }
  };

  const handleFetchHar = async (e) => {
    if (e) e.preventDefault();
    if (!harFile) {
      setError('Please select a .har file first.');
      return;
    }

    if (abortRef.current) {
      try { abortRef.current.abort(); } catch {}
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError('');
    setElapsedSec(0);
    setResult(null);
    setSectionFilter('ALL');
    setSourceFilter('ALL');
    setRouteKindFilter('ALL');
    setSearchQuery('');
    setDisplayLimit(100);
    setExpandedMap({});
    setTreeLimitsMap({});

    try {
      const formData = new FormData();
      formData.append('file', harFile);
      formData.append('includeCapturedHtmlLinks', String(includeCapturedHtmlLinks));
      // Do not cap .har extraction — preserve 100% of captured URLs (server applies safe 250k OOM ceiling)

      const res = await fetch('/api/sitemap', {
        method: 'POST',
        signal: controller.signal,
        body: formData
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok || (!payload.success && !payload.data)) {
        setError(payload.error || `Failed to parse .har file (HTTP ${res.status}).`);
      } else {
        setResult(payload.data);
        const initialExpanded = {};
        (payload.data?.tree?.children || []).slice(0, 8).forEach((child) => {
          initialExpanded[child.path] = true;
        });
        setExpandedMap(initialExpanded);
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        setError('HAR extraction cancelled.');
      } else {
        setError(err?.message || 'Error while extracting sitemap from .har file.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectHarFile = (file) => {
    if (!file) return;
    setError('');
    setHarFile(file);
  };

  const handleStop = () => {
    if (abortRef.current) {
      try { abortRef.current.abort(); } catch {}
    }
  };

  const allUrls = result?.urls || [];

  const filteredUrls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allUrls.filter((u) => {
      if (sectionFilter !== 'ALL' && u.section !== sectionFilter) return false;
      if (sourceFilter !== 'ALL' && u.sourceSitemap !== sourceFilter) return false;
      if (routeKindFilter === 'STATIC' && u.isDynamic) return false;
      if (routeKindFilter === 'DYNAMIC' && !u.isDynamic) return false;
      if (q) {
        const hay = `${u.loc} ${u.lastmod || ''} ${u.changefreq || ''} ${u.title || ''} ${u.discoveryMethod || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'lastmod') {
        cmp = String(a.lastmod || '').localeCompare(String(b.lastmod || ''));
      } else if (sortBy === 'priority') {
        cmp = (parseFloat(a.priority || '-1') || -1) - (parseFloat(b.priority || '-1') || -1);
      } else if (sortBy === 'depth') {
        cmp = (a.depth || 0) - (b.depth || 0);
      } else {
        cmp = String(a.loc || '').localeCompare(String(b.loc || ''));
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [allUrls, sectionFilter, sourceFilter, routeKindFilter, searchQuery, sortBy, sortDir]);

  const handleSort = (column) => {
    if (sortBy === column) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortDir(column === 'priority' || column === 'lastmod' ? 'desc' : 'asc');
    }
  };

  const handleCopySingle = (url) => {
    try {
      navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 1600);
    } catch {}
  };

  const handleCopyAllFiltered = () => {
    try {
      navigator.clipboard.writeText(filteredUrls.map((u) => u.loc).join('\n'));
      setCopiedBulk(true);
      setTimeout(() => setCopiedBulk(false), 1800);
    } catch {}
  };

  const hostnameSlug = useMemo(() => {
    try {
      return new URL(result?.canonicalOrigin || targetUrl).hostname.replace(/[^a-z0-9.-]/gi, '_');
    } catch {
      return 'sitemap';
    }
  }, [result, targetUrl]);

  const handleExportXml = () => {
    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    ];
    filteredUrls.forEach((u) => {
      // Skip dynamic template patterns (:id, *) so exported sitemap.xml stays valid for Search Console
      if (u.isDynamic) return;
      lines.push('  <url>');
      lines.push(`    <loc>${escapeXmlClient(u.loc)}</loc>`);
      if (u.lastmod) lines.push(`    <lastmod>${escapeXmlClient(u.lastmod)}</lastmod>`);
      if (u.changefreq) lines.push(`    <changefreq>${escapeXmlClient(u.changefreq)}</changefreq>`);
      if (u.priority) lines.push(`    <priority>${escapeXmlClient(u.priority)}</priority>`);
      lines.push('  </url>');
    });
    lines.push('</urlset>');
    triggerDownload(lines.join('\n'), `${hostnameSlug}-sitemap.xml`, 'application/xml;charset=utf-8');
  };

  const handleExportCsv = () => {
    const header = ['url', 'section', 'depth', 'lastmod', 'changefreq', 'priority', 'images', 'alternates', 'method', 'source_sitemap'];
    const rows = filteredUrls.map((u) => [
      escapeCsvCell(u.loc),
      escapeCsvCell(u.section),
      u.depth,
      escapeCsvCell(u.lastmod || ''),
      escapeCsvCell(u.changefreq || ''),
      escapeCsvCell(u.priority || ''),
      u.imagesCount || 0,
      u.alternatesCount || 0,
      escapeCsvCell(u.discoveryMethod || ''),
      escapeCsvCell(u.sourceSitemap || '')
    ].join(','));
    triggerDownload([header.join(','), ...rows].join('\n'), `${hostnameSlug}-sitemap.csv`, 'text/csv;charset=utf-8');
  };

  const handleExportPdf = () => {
    if (!result) return;
    openAndPrintSitemapPdf(result, filteredUrls);
  };

  const handleExportJson = () => {
    triggerDownload(
      JSON.stringify({
        targetUrl: result?.targetUrl,
        canonicalOrigin: result?.canonicalOrigin,
        status: result?.status,
        exportedCount: filteredUrls.length,
        sitemaps: result?.sitemaps || [],
        urls: filteredUrls
      }, null, 2),
      `${hostnameSlug}-sitemap.json`,
      'application/json;charset=utf-8'
    );
  };

  const toggleTreeNode = (nodePath) => {
    setExpandedMap((prev) => ({ ...prev, [nodePath]: !prev[nodePath] }));
  };

  const handleTreeShowMore = (folderPath, nextLimit) => {
    setTreeLimitsMap((prev) => ({ ...prev, [folderPath]: nextLimit }));
  };

  const expandTopLevelTree = () => {
    const next = {};
    (result?.sections || []).slice(0, 30).forEach((sec) => {
      if (sec.name && sec.name !== '/') next[sec.name] = true;
    });
    setExpandedMap(next);
  };

  const collapseAllTree = () => {
    setExpandedMap({});
    setTreeLimitsMap({});
    setTreeLimitsMap({});
  };

  const uniqueSourceSitemaps = useMemo(() => {
    const set = new Set();
    allUrls.forEach((u) => { if (u.sourceSitemap) set.add(u.sourceSitemap); });
    return Array.from(set);
  }, [allUrls]);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Top Navbar */}
      <nav className="w-full border-b border-border chrome-bar sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/" className="shrink-0" title="Back to BendLens Studio">
              <Logo size="sm" />
            </Link>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20">
              <FolderTree className="h-3 w-3" />
              <span>Sitemap Explorer</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link href="/" className="btn-secondary text-xs py-2 px-3 flex items-center gap-1.5 whitespace-nowrap">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Back to Studio</span>
            </Link>
            <ThemeToggle theme={theme} onToggle={() => toggleTheme()} onChange={toggleTheme} />
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-8 py-8 sm:py-10">
        {/* Header */}
        <div className="mb-6">
          <div className="section-label mb-1.5">Standalone URL Discovery Utility</div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground mb-2">
            Website Sitemap Explorer
          </h1>
          <p className="text-sm text-muted max-w-2xl">
            Discover and inspect the complete XML sitemap hierarchy of any URL — including <code className="font-mono text-xs px-1 py-0.5 rounded bg-surface-raised border border-border">robots.txt</code> directives, nested sitemap indexes, compressed <code className="font-mono text-xs px-1 py-0.5 rounded bg-surface-raised border border-border">.xml.gz</code> files, and optional internal link fallback. Completely separate from the API crawler.
          </p>
        </div>

        {/* Input Shell */}
        <div className="ingestion-shell p-5 sm:p-6 mb-6 shadow-card">
          {/* Mode Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="text-xs font-semibold text-muted">
              {inputMode === 'url'
                ? 'Fetch sitemap directly from a live URL'
                : 'Extract captured XML sitemaps & visited pages from a browser .har file'}
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-raised border border-border w-fit">
              <button
                type="button"
                onClick={() => { setInputMode('url'); setError(''); }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  inputMode === 'url'
                    ? 'bg-surface text-foreground border border-border shadow-subtle'
                    : 'text-muted hover:text-foreground border border-transparent'
                }`}
              >
                <Globe className="h-3.5 w-3.5 text-brand" />
                <span>Live URL</span>
              </button>
              <button
                type="button"
                onClick={() => { setInputMode('har'); setError(''); }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  inputMode === 'har'
                    ? 'bg-surface text-foreground border border-border shadow-subtle'
                    : 'text-muted hover:text-foreground border border-transparent'
                }`}
              >
                <UploadCloud className="h-3.5 w-3.5 text-brand" />
                <span>Import .har</span>
              </button>
            </div>
          </div>

          {inputMode === 'url' ? (
          <form onSubmit={handleFetch} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Globe className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-brand pointer-events-none" />
                <input
                  type="text"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder="https://example.com or https://example.com/sitemap.xml"
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-surface-subtle border border-border focus:border-brand outline-none text-sm font-mono text-foreground placeholder:text-muted transition-colors"
                  disabled={isLoading}
                />
                {targetUrl && !isLoading && (
                  <button
                    type="button"
                    onClick={() => setTargetUrl('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-muted hover:text-foreground"
                    aria-label="Clear URL"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isLoading ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="btn-danger text-xs py-2.5 px-4 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <StopCircle className="h-3.5 w-3.5" />
                    <span>Stop ({elapsedSec}s)</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="btn-primary text-xs py-2.5 px-5 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Get Sitemap</span>
                  </button>
                )}
              </div>
            </div>
          </form>
          ) : (
          <form onSubmit={handleFetchHar} className="space-y-4">
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDraggingHar(true); }}
              onDragLeave={() => setIsDraggingHar(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingHar(false);
                const dropped = e.dataTransfer?.files?.[0];
                if (dropped) handleSelectHarFile(dropped);
              }}
              onClick={() => harInputRef.current?.click()}
              className={`rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ${
                isDraggingHar
                  ? 'border-brand bg-indigo-50 dark:bg-indigo-500/10'
                  : 'border-border bg-surface-subtle hover:border-brand'
              }`}
            >
              <input
                ref={harInputRef}
                type="file"
                accept=".har,.json,application/json"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) handleSelectHarFile(chosen);
                }}
              />
              {harFile ? (
                <div className="flex items-center justify-center gap-3 flex-wrap">
                  <FileCode className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <div className="text-left">
                    <div className="text-xs font-bold font-mono text-foreground">{harFile.name}</div>
                    <div className="text-[11px] text-muted">{formatBytes(harFile.size)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHarFile(null);
                      if (harInputRef.current) harInputRef.current.value = '';
                    }}
                    className="p-1.5 rounded-lg hover:bg-surface-raised text-muted hover:text-foreground"
                    title="Remove file"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <UploadCloud className="h-7 w-7 text-brand mx-auto mb-2" />
                  <div className="text-xs font-bold text-foreground mb-1">
                    Drop a browser <code className="font-mono">.har</code> file here, or click to browse
                  </div>
                  <div className="text-[11px] text-muted max-w-xl mx-auto">
                    DevTools → Network tab → Export HAR (with content). Tip: visit <code className="font-mono">/sitemap.xml</code> while recording to capture the full XML sitemap even on WAF/login-protected sites.
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-xs cursor-pointer text-foreground">
                  <input
                    type="checkbox"
                    checked={includeCapturedHtmlLinks}
                    onChange={(e) => setIncludeCapturedHtmlLinks(e.target.checked)}
                    className="rounded border-border accent-indigo-600"
                  />
                  <span>Include internal links found inside captured HTML pages</span>
                </label>
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>Parsed 100% locally in memory — Authorization, Cookie &amp; POST body secrets are ignored.</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isLoading ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    className="btn-danger text-xs py-2.5 px-4 flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <StopCircle className="h-3.5 w-3.5" />
                    <span>Stop ({elapsedSec}s)</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!harFile}
                    className="btn-primary text-xs py-2.5 px-5 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    <span>Extract Sitemap from .har</span>
                  </button>
                )}
              </div>
            </div>
          </form>
          )}
        </div>

        {/* Loading State with Real-Time Streaming Telemetry */}
        {isLoading && (
          <div className="rounded-xl border border-border bg-surface p-6 sm:p-8 text-center shadow-card mb-6 space-y-4">
            <RefreshCw className="h-7 w-7 text-brand animate-spin mx-auto" />
            <div>
              <div className="text-sm font-bold text-foreground mb-1">
                {liveProgress?.processedSitemaps > 0
                  ? 'Scanning Complete Sitemap Hierarchy…'
                  : 'Discovering & Parsing Sitemaps…'}
              </div>
              <div className="text-xs text-muted">
                Checking <span className="font-mono">robots.txt</span>, XML sitemaps, nested indexes, feeds, and app routes ({elapsedSec}s)
              </div>
            </div>

            {liveProgress && (
              <div className="max-w-2xl mx-auto space-y-3 pt-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-left">
                  <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase text-muted">URLs Found</div>
                    <div className="text-base font-extrabold font-mono text-indigo-700 dark:text-indigo-400">
                      {(liveProgress.totalUrls || 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase text-muted">Sitemaps Done</div>
                    <div className="text-base font-extrabold font-mono text-foreground">
                      {(liveProgress.processedSitemaps || 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase text-muted">In Queue</div>
                    <div className="text-base font-extrabold font-mono text-foreground">
                      {(liveProgress.queuedSitemaps || 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-subtle px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase text-muted">Errors</div>
                    <div className={`text-base font-extrabold font-mono ${(liveProgress.errorsCount || 0) > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                      {(liveProgress.errorsCount || 0).toLocaleString()}
                    </div>
                  </div>
                </div>
                {liveProgress.activeUrl && (
                  <div className="text-[11px] font-mono text-muted truncate px-2" title={liveProgress.activeUrl}>
                    Scanning: {liveProgress.activeUrl}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Error Banner */}
        {error && !isLoading && (
          <div className="rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 p-4 mb-6 flex items-start gap-3">
            <AlertCircle className="h-4 w-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs text-rose-800 dark:text-rose-300">
              <div className="font-bold mb-0.5">Unable to fetch sitemap</div>
              <div>{error}</div>
            </div>
          </div>
        )}

        {/* Results */}
        {result && !isLoading && (
          <div className="space-y-5">
            {/* Status Notice Banner */}
            {result.status === 'found' && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span>
                    {result.notice || (
                      <>
                        Successfully discovered <strong>{result.stats.totalUrls.toLocaleString()}</strong> unique URLs across{' '}
                        <strong>{result.stats.totalSitemaps}</strong> sitemap source{result.stats.totalSitemaps === 1 ? '' : 's'} on{' '}
                        <code className="font-mono">{result.canonicalOrigin}</code>
                        {result.stats.truncated && ' (truncated at configured limit)'}.
                      </>
                    )}
                  </span>
                </div>
                <span className="chip text-[11px] font-mono text-emerald-700 dark:text-emerald-300">
                  <Clock className="h-3 w-3" /> {result.durationMs}ms
                </span>
              </div>
            )}

            {result.status === 'spa_generated' && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/25 bg-indigo-50 dark:bg-indigo-500/10 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-start gap-2.5 text-xs text-indigo-800 dark:text-indigo-300">
                  <CheckCircle2 className="h-4 w-4 text-indigo-700 dark:text-indigo-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold mb-0.5">Sitemap Generated from Live SPA Router Bundles</div>
                    <div>
                      {result.notice}{' '}
                      {result.stats?.spaDynamicRoutesCount > 0 && (
                        <span>XML export automatically excludes <code className="font-mono">:param</code> / wildcard templates for valid <code className="font-mono">sitemap.xml</code> output.</span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="chip text-[11px] font-mono text-indigo-700 dark:text-indigo-300">
                  <Clock className="h-3 w-3" /> {result.durationMs}ms
                </span>
              </div>
            )}

            {(result.stats?.missingChildSitemapsCount > 0 || result.stats?.uncapturedRobotsSitemapsCount > 0) && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-500/25 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
                <Info className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold mb-0.5">Missing Referenced Sitemap Files</div>
                  <div>
                    {(result.stats.missingChildSitemapsCount || 0) + (result.stats.uncapturedRobotsSitemapsCount || 0)} sitemap file(s) referenced inside the captured sitemap index or <code className="font-mono">robots.txt</code> were not recorded in this <code className="font-mono">.har</code>. Open the <strong>Sources</strong> tab to see every missing URL so nothing is missed.
                  </div>
                </div>
              </div>
            )}

            {(result.status === 'feed_discovered' || result.status === 'archive_discovered') && (
              <div className="rounded-xl border border-sky-200 dark:border-sky-500/25 bg-sky-50 dark:bg-sky-500/10 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-start gap-2.5 text-xs text-sky-800 dark:text-sky-300">
                  <CheckCircle2 className="h-4 w-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold mb-0.5">
                      {result.status === 'feed_discovered'
                        ? 'Discovered via RSS / Atom Feed'
                        : 'Discovered via Public Internet Archive Index'}
                    </div>
                    <div>{result.notice}</div>
                  </div>
                </div>
                <span className="chip text-[11px] font-mono text-sky-700 dark:text-sky-300">
                  <Clock className="h-3 w-3" /> {result.durationMs}ms
                </span>
              </div>
            )}

            {(result.status === 'html_fallback' || result.status === 'found_empty' || result.status === 'not_found') && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-500/25 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
                <Info className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold mb-0.5">
                    {result.status === 'html_fallback' ? 'HTML Link Fallback Used' : result.status === 'found_empty' ? 'Empty Sitemap' : 'No XML Sitemap Found'}
                  </div>
                  <div>{result.notice}</div>
                </div>
              </div>
            )}

            {/* KPI Summary Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {[
                { label: 'Total URLs', value: result.stats.totalUrls.toLocaleString(), icon: Link2, tone: 'text-indigo-700 dark:text-indigo-400' },
                { label: 'Sitemaps', value: result.stats.totalSitemaps.toLocaleString(), icon: FileCode, tone: 'text-cyan-700 dark:text-cyan-400' },
                { label: 'Sections', value: result.stats.sectionsCount.toLocaleString(), icon: Layers, tone: 'text-purple-700 dark:text-purple-400' },
                { label: 'Max Depth', value: result.stats.maxDepth, icon: FolderTree, tone: 'text-emerald-700 dark:text-emerald-400' },
                { label: 'With Lastmod', value: result.stats.withLastmod.toLocaleString(), icon: Clock, tone: 'text-amber-700 dark:text-amber-400' },
                { label: 'robots.txt', value: result.robotsTxt?.found ? 'Found' : 'Missing', icon: FileText, tone: result.robotsTxt?.found ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted' }
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.label} className="rounded-xl border border-border bg-surface p-3.5 shadow-subtle">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted mb-1">
                      <Icon className={`h-3.5 w-3.5 ${stat.tone}`} />
                      <span>{stat.label}</span>
                    </div>
                    <div className="text-lg font-extrabold tracking-tight text-foreground font-mono">
                      {stat.value}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Toolbar: View Switcher + Export Controls */}
            <div className="rounded-xl border border-border bg-surface p-4 shadow-card space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* View Tabs */}
                <div className="flex items-center gap-1 p-1 rounded-xl bg-surface-raised border border-border w-fit">
                  {[
                    { id: 'table', label: 'Table', icon: Table2, count: filteredUrls.length },
                    { id: 'tree', label: 'Tree', icon: FolderTree, count: result.stats.sectionsCount },
                    { id: 'sources', label: 'Sources', icon: FileCode, count: result.sitemaps.length }
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = viewMode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setViewMode(tab.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          active
                            ? 'bg-surface text-foreground border border-border shadow-subtle'
                            : 'text-muted hover:text-foreground border border-transparent'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{tab.label}</span>
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-surface-subtle text-muted">
                          {tab.count.toLocaleString()}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Exports */}
                {filteredUrls.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleCopyAllFiltered}
                      className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5"
                    >
                      {copiedBulk ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedBulk ? 'Copied URLs' : 'Copy URLs'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportXml}
                      className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>XML</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPdf}
                      className="btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5"
                      title="Generate print-ready Sitemap PDF Report"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>PDF</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Filter Bar (for Table and Tree) */}
              {viewMode !== 'sources' && allUrls.length > 0 && (
                <div className="flex flex-col md:flex-row gap-2.5 pt-3 border-t border-border">
                  <div className="relative flex-1">
                    <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setDisplayLimit(100);
                      }}
                      placeholder="Filter URLs by path, keyword, or date…"
                      className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface-subtle border border-border text-xs font-mono text-foreground placeholder:text-muted outline-none focus:border-brand"
                    />
                  </div>

                  {viewMode === 'table' && (
                    <>
                      <select
                        value={sectionFilter}
                        onChange={(e) => {
                          setSectionFilter(e.target.value);
                          setDisplayLimit(100);
                        }}
                        className="px-3 py-2 rounded-lg bg-surface-subtle border border-border text-xs text-foreground outline-none focus:border-brand"
                      >
                        <option value="ALL">All Sections ({allUrls.length.toLocaleString()})</option>
                        {(result.sections || []).slice(0, 300).map((sec) => (
                          <option key={sec.name} value={sec.name}>
                            {sec.name} ({sec.count.toLocaleString()})
                          </option>
                        ))}
                      </select>

                      {result.stats?.spaDynamicRoutesCount > 0 && (
                        <select
                          value={routeKindFilter}
                          onChange={(e) => {
                            setRouteKindFilter(e.target.value);
                            setDisplayLimit(100);
                          }}
                          className="px-3 py-2 rounded-lg bg-surface-subtle border border-border text-xs text-foreground outline-none focus:border-brand"
                        >
                          <option value="ALL">All Routes ({allUrls.length.toLocaleString()})</option>
                          <option value="STATIC">Static Only ({(allUrls.length - (result.stats.spaDynamicRoutesCount || 0)).toLocaleString()})</option>
                          <option value="DYNAMIC">Dynamic Templates ({result.stats.spaDynamicRoutesCount.toLocaleString()})</option>
                        </select>
                      )}

                      {uniqueSourceSitemaps.length > 1 && (
                        <select
                          value={sourceFilter}
                          onChange={(e) => {
                            setSourceFilter(e.target.value);
                            setDisplayLimit(100);
                          }}
                          className="px-3 py-2 rounded-lg bg-surface-subtle border border-border text-xs text-foreground outline-none focus:border-brand max-w-[260px]"
                        >
                          <option value="ALL">All Sources ({uniqueSourceSitemaps.length})</option>
                          {uniqueSourceSitemaps.map((src) => {
                            let label = src;
                            try { label = new URL(src).pathname; } catch {}
                            return (
                              <option key={src} value={src}>{label}</option>
                            );
                          })}
                        </select>
                      )}
                    </>
                  )}

                  {viewMode === 'tree' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button type="button" onClick={expandTopLevelTree} className="btn-ghost text-xs py-2 px-3">
                        Expand Top Level
                      </button>
                      <button type="button" onClick={collapseAllTree} className="btn-ghost text-xs py-2 px-3">
                        Collapse All
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* VIEW 1: TABLE */}
              {viewMode === 'table' && (
                <div>
                  {filteredUrls.length === 0 ? (
                    <div className="py-12 text-center text-xs text-muted">
                      {allUrls.length === 0 ? 'No URLs were discovered.' : 'No URLs match your current filters.'}
                    </div>
                  ) : (
                    <>
                      <div className="overflow-x-auto rounded-lg border border-border">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-surface-raised border-b border-border text-[11px] uppercase tracking-wider text-muted">
                            <tr>
                              <th className="py-2.5 px-3 font-semibold">
                                <button type="button" onClick={() => handleSort('loc')} className="hover:text-foreground">
                                  URL {sortBy === 'loc' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                                </button>
                              </th>
                              <th className="py-2.5 px-3 font-semibold whitespace-nowrap hidden md:table-cell">Section</th>
                              <th className="py-2.5 px-3 font-semibold whitespace-nowrap hidden sm:table-cell">
                                <button type="button" onClick={() => handleSort('depth')} className="hover:text-foreground">
                                  Depth {sortBy === 'depth' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                                </button>
                              </th>
                              <th className="py-2.5 px-3 font-semibold whitespace-nowrap hidden lg:table-cell">
                                <button type="button" onClick={() => handleSort('lastmod')} className="hover:text-foreground">
                                  Last Modified {sortBy === 'lastmod' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                                </button>
                              </th>
                              <th className="py-2.5 px-3 font-semibold whitespace-nowrap hidden lg:table-cell">
                                <button type="button" onClick={() => handleSort('priority')} className="hover:text-foreground">
                                  Priority {sortBy === 'priority' ? (sortDir === 'asc' ? '↑' : '↓') : ''}
                                </button>
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-right w-20">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border text-xs">
                            {filteredUrls.slice(0, displayLimit).map((u) => (
                              <tr key={u.loc} className="hover:bg-surface-subtle transition-colors">
                                <td className="py-2 px-3 font-mono text-foreground max-w-[520px] truncate" title={u.loc}>
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <a
                                      href={u.loc}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="hover:text-brand transition-colors truncate"
                                    >
                                      {u.loc}
                                    </a>
                                    {u.isDynamic && (
                                      <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/20 shrink-0">
                                        DYNAMIC
                                      </span>
                                    )}
                                    {u.discoveryMethod === 'spa-bundle' && (
                                      <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20 shrink-0">
                                        SPA
                                      </span>
                                    )}
                                    {(u.discoveryMethod === 'har-referer' || u.discoveryMethod === 'har-redirect') && (
                                      <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold bg-cyan-50 dark:bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-500/20 shrink-0">
                                        {u.discoveryMethod === 'har-referer' ? 'REFERER' : 'REDIRECT'}
                                      </span>
                                    )}
                                    {(u.discoveryMethod === 'feed' || u.discoveryMethod === 'wayback-cdx') && (
                                      <span className="px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-200 dark:border-sky-500/20 shrink-0">
                                        {u.discoveryMethod === 'feed' ? 'FEED' : 'ARCHIVE'}
                                      </span>
                                    )}
                                  </div>
                                  {u.title && (
                                    <div className="font-sans text-[11px] text-muted truncate mt-0.5">{u.title}</div>
                                  )}
                                </td>
                                <td className="py-2 px-3 hidden md:table-cell whitespace-nowrap">
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-500/20">
                                    {u.section}
                                  </span>
                                </td>
                                <td className="py-2 px-3 hidden sm:table-cell font-mono text-muted">{u.depth}</td>
                                <td className="py-2 px-3 hidden lg:table-cell font-mono text-muted whitespace-nowrap">{u.lastmod || '—'}</td>
                                <td className="py-2 px-3 hidden lg:table-cell font-mono text-muted">{u.priority || '—'}</td>
                                <td className="py-2 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleCopySingle(u.loc)}
                                      className="p-1.5 rounded hover:bg-surface-raised text-muted hover:text-foreground transition-colors"
                                      title="Copy URL"
                                    >
                                      {copiedUrl === u.loc ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                      ) : (
                                        <Copy className="h-3.5 w-3.5" />
                                      )}
                                    </button>
                                    <a
                                      href={u.loc}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-1.5 rounded hover:bg-surface-raised text-muted hover:text-brand transition-colors"
                                      title="Open URL"
                                    >
                                      <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {filteredUrls.length > displayLimit && (
                        <div className="mt-4 flex items-center justify-between text-xs text-muted">
                          <span>
                            Showing {displayLimit.toLocaleString()} of {filteredUrls.length.toLocaleString()} URLs
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setDisplayLimit((n) => n + 200)}
                              className="btn-secondary text-xs py-1.5 px-3"
                            >
                              Show 200 More
                            </button>
                            <button
                              type="button"
                              onClick={() => setDisplayLimit(filteredUrls.length)}
                              className="btn-ghost text-xs py-1.5 px-3"
                            >
                              Show All
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* VIEW 2: TREE (100% Uncapped Lazy On-Demand Hierarchy) */}
              {viewMode === 'tree' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-muted px-1">
                    <span>
                      Showing complete uncapped hierarchy for <strong className="text-foreground font-mono">{filteredUrls.length.toLocaleString()}</strong> URLs — click any folder to expand on demand.
                    </span>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-subtle p-3 max-h-[640px] overflow-y-auto">
                    {filteredUrls.length > 0 ? (
                      <LazyTreeBranch
                        name="/"
                        path="/"
                        urls={filteredUrls}
                        depth={0}
                        directUrl={null}
                        expandedMap={expandedMap}
                        limitsMap={treeLimitsMap}
                        onToggle={toggleTreeNode}
                        onShowMore={handleTreeShowMore}
                        onCopy={handleCopySingle}
                        copiedUrl={copiedUrl}
                      />
                    ) : (
                      <div className="py-10 text-center text-xs text-muted">
                        {allUrls.length === 0 ? 'No URL hierarchy available.' : 'No URLs match your search filter.'}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* VIEW 3: SOURCES */}
              {viewMode === 'sources' && (
                <div className="space-y-4">
                  {/* HAR Extraction Breakdown */}
                  {result.stats?.fromHar && (
                    <div className="rounded-lg border border-indigo-200 dark:border-indigo-500/20 bg-indigo-50 dark:bg-indigo-500/10 p-4">
                      <div className="text-xs font-bold text-indigo-800 dark:text-indigo-300 mb-2">
                        HAR Completeness Breakdown ({result.stats.totalSourcesChecked?.toLocaleString() || 0} entries inspected)
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[11px]">
                        <div className="rounded-lg bg-surface border border-border px-2.5 py-2">
                          <div className="text-muted">XML Sitemap</div>
                          <div className="font-mono font-bold text-foreground">{(result.stats.xmlUrlsCount || 0).toLocaleString()}</div>
                        </div>
                        <div className="rounded-lg bg-surface border border-border px-2.5 py-2">
                          <div className="text-muted">Visited Pages</div>
                          <div className="font-mono font-bold text-foreground">{(result.stats.visitedPagesCount || 0).toLocaleString()}</div>
                        </div>
                        <div className="rounded-lg bg-surface border border-border px-2.5 py-2">
                          <div className="text-muted">HTML Links</div>
                          <div className="font-mono font-bold text-foreground">{(result.stats.htmlLinksCount || 0).toLocaleString()}</div>
                        </div>
                        <div className="rounded-lg bg-surface border border-border px-2.5 py-2">
                          <div className="text-muted">SPA Referers</div>
                          <div className="font-mono font-bold text-foreground">{(result.stats.refererPagesCount || 0).toLocaleString()}</div>
                        </div>
                        <div className="rounded-lg bg-surface border border-border px-2.5 py-2">
                          <div className="text-muted">Redirects</div>
                          <div className="font-mono font-bold text-foreground">{(result.stats.redirectUrlsCount || 0).toLocaleString()}</div>
                        </div>
                      </div>
                      {result.stats.subdomainsCovered?.length > 0 && (
                        <div className="mt-2.5 text-[11px] text-indigo-800 dark:text-indigo-300 font-mono">
                          Hosts covered ({result.stats.subdomainsCovered.length}): {result.stats.subdomainsCovered.join(', ')}
                        </div>
                      )}
                    </div>
                  )}
                  {/* robots.txt card */}
                  <div className="rounded-lg border border-border bg-surface-subtle p-4">
                    <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                      <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                        <FileText className="h-4 w-4 text-brand" />
                        <span>robots.txt Inspection</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          result.robotsTxt?.found
                            ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                            : 'bg-surface-raised text-muted border-border'
                        }`}
                      >
                        {result.robotsTxt?.found ? 'FOUND' : 'NOT FOUND'}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-muted mb-2 break-all">{result.robotsTxt?.url}</div>
                    {result.robotsTxt?.sitemaps?.length > 0 ? (
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-foreground">
                          Declared Sitemaps ({result.robotsTxt.sitemaps.length}):
                        </div>
                        {result.robotsTxt.sitemaps.map((sm) => (
                          <div key={sm} className="text-xs font-mono text-indigo-700 dark:text-indigo-400 break-all">
                            <a href={sm} target="_blank" rel="noopener noreferrer" className="hover:underline">
                              {sm}
                            </a>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-muted">No <code className="font-mono">Sitemap:</code> directives listed.</div>
                    )}
                  </div>

                  {/* Discovered Sitemap Files */}
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-surface-raised border-b border-border text-[11px] uppercase tracking-wider text-muted">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Sitemap Source</th>
                          <th className="py-2.5 px-3 font-semibold">Type</th>
                          <th className="py-2.5 px-3 font-semibold">Status</th>
                          <th className="py-2.5 px-3 font-semibold">Entries</th>
                          <th className="py-2.5 px-3 font-semibold">Size</th>
                          <th className="py-2.5 px-3 font-semibold">Via</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {result.sitemaps.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-8 text-center text-muted">
                              No sitemap files responded with valid content.
                            </td>
                          </tr>
                        ) : (
                          result.sitemaps.map((sm) => (
                            <tr key={`${sm.url}-${sm.discoveredVia}`} className="hover:bg-surface-subtle">
                              <td className="py-2.5 px-3 font-mono text-foreground max-w-[380px] break-all">
                                <a href={sm.url} target="_blank" rel="noopener noreferrer" className="hover:text-brand">
                                  {sm.url}
                                </a>
                                {sm.error && (
                                  <div className="text-[11px] font-sans text-rose-700 dark:text-rose-400 mt-0.5">{sm.error}</div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 uppercase font-mono text-[10px] text-muted whitespace-nowrap">
                                {sm.type}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                                    sm.type !== 'error' && sm.status >= 200 && sm.status < 300
                                      ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20'
                                      : 'bg-rose-50 dark:bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-500/20'
                                  }`}
                                >
                                  {sm.status || 'ERR'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-foreground whitespace-nowrap">
                                {sm.type === 'index' ? `${sm.childCount} child` : sm.urlCount.toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-muted whitespace-nowrap">
                                {formatBytes(sm.sizeBytes)}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[11px] text-muted whitespace-nowrap">
                                {sm.discoveredVia.startsWith('index:') ? 'sitemap index' : sm.discoveredVia}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
