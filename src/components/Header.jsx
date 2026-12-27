'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Logo from '@/components/Logo';
import UpdateIndicator from '@/components/UpdateIndicator';
import ThemeToggle from '@/components/ThemeToggle';
import useIsDesktop from '@/lib/useIsDesktop';
import {
  FolderSearch, Play, Download, Sparkles, Database,
  FileCode, Cpu, CheckCircle2, RefreshCw,
  Activity, ChevronRight, Globe, Printer, Cloud, Layers, Code2, Workflow, Scale, ShieldCheck, FolderTree
} from 'lucide-react';
import { openAndPrintApiReport } from '@/lib/generators/apiPdfReportGenerator';
import { getApiServicesCount } from '@/lib/apiCountHelper';
import ApiBreakdownModal from '@/components/ApiBreakdownModal';
import SubdomainsModal from '@/components/SubdomainsModal';
import LegalDocumentsModal from '@/components/LegalDocumentsModal';
import CrawlerAccuracyProofModal from '@/components/CrawlerAccuracyProofModal';

export default function Header({
  onAnalyze,
  onLoadSample,
  onExport,
  isLoading,
  analysisData,
  currentPath,
  setCurrentPath,
  theme,
  onToggleTheme,
  isLocalApp = false,
  onDownloadApp,
  onOpenApiFlow
}) {
  const hasAnalysis = !!analysisData;
  const [showApiBreakdown, setShowApiBreakdown] = useState(false);
  const [showSubdomainsModal, setShowSubdomainsModal] = useState(false);
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState('privacy');
  const [showCrawlerProof, setShowCrawlerProof] = useState(false);
  const [crawlerProofTab, setCrawlerProofTab] = useState('matrix');
  // Downloaded (Electron) users already have the app: never offer it again.
  const isDesktop = useIsDesktop();
  const isLocal = isLocalApp;
  const isUrl = (currentPath || '').startsWith('http://') || (currentPath || '').startsWith('https://') || /^(?:api\.|github\.com|gitlab\.com|(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(?:\/|$))/i.test(currentPath || '');

  return (
    <>
      <header className="relative border-b border-border chrome-bar px-4 sm:px-6 py-3 transition-colors">
        <div className="w-full max-w-[1720px] mx-auto">
          {/* Primary row: brand, path input, and system controls */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            {/* Brand cluster */}
            <div className="flex items-center gap-3 shrink-0">
              <Logo size="sm" />
              {hasAnalysis && (
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/[0.08] border border-emerald-500/20 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-60" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                  </span>
                  <span>AST Engine · Local</span>
                </div>
              )}
            </div>

            {/* Path input + scan actions */}
            <div className="w-full lg:flex-1 flex items-center gap-2 max-w-2xl min-w-0">
              {/* Input Box - Guaranteed ample width so it never collapses */}
              <div className="relative flex-1 min-w-[200px]">
                {isUrl ? (
                  <Globe className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-brand pointer-events-none" />
                ) : (
                  <FolderSearch className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
                )}
                <input
                  type="text"
                  value={currentPath}
                  onChange={(e) => {
                    const clean = (e.target.value || '').toString().trim().replace(/^["'`]+|["'`]+$/g, '').trim();
                    setCurrentPath(clean);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onAnalyze(currentPath);
                  }}
                  placeholder="Path to backend codebase or Git / OpenAPI URL (https://…)…"
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-surface-subtle border border-border focus:border-brand outline-none text-foreground font-mono placeholder:text-muted transition-all shadow-subtle"
                />
              </div>

              {/* Scan Buttons Cluster */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => onAnalyze(currentPath)}
                  disabled={isLoading}
                  className="btn-primary text-xs py-2 px-3.5 whitespace-nowrap flex items-center gap-1.5"
                  title="Trigger AST Rescan"
                >
                  {isLoading ? (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  ) : (
                    <Play className="h-3 w-3 fill-current" />
                  )}
                  <span>Rescan</span>
                </button>

                <button
                  onClick={onLoadSample}
                  disabled={isLoading}
                  className="btn-secondary text-xs py-2 px-3 whitespace-nowrap"
                  title="Load built-in multi-service e-commerce architecture demo"
                >
                  <Sparkles className="h-3 w-3 text-brand" />
                  <span className="hidden sm:inline">Sample</span>
                </button>
              </div>
            </div>

            {/* System controls */}
            <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
              <Link
                href="/sitemap"
                className="btn-secondary text-xs py-2 px-3 whitespace-nowrap flex items-center gap-1.5"
                title="Open standalone Website Sitemap Explorer"
              >
                <FolderTree className="h-3.5 w-3.5 text-brand" />
                <span className="hidden sm:inline">Sitemap</span>
              </Link>
              {onDownloadApp && !isDesktop && !isLocal && (
                <button
                  onClick={onDownloadApp}
                  className="btn-primary text-xs py-2 px-3 whitespace-nowrap hidden sm:flex"
                  title="Download Desktop App for direct folder scanning"
                >
                  <Download className="h-3 w-3" />
                  <span>Download App</span>
                </button>
              )}
              <UpdateIndicator />
              <ThemeToggle
                theme={theme}
                onToggle={onToggleTheme}
                onChange={(newTheme) => {
                  if (onToggleTheme) onToggleTheme(newTheme);
                }}
              />
            </div>
          </div>

          {/* Secondary Row: Telemetry Stats & Analysis Action Suite */}
          {hasAnalysis && (
            <div className="mt-2.5 pt-2.5 border-t border-border-subtle flex flex-col 2xl:flex-row items-start 2xl:items-center justify-between gap-3 text-[11px]">
              {/* Left: Discovered Telemetry Stats */}
              <div className="flex items-center gap-2 flex-wrap min-w-0 max-w-full">
                <span className="chip !py-1 shrink-0 max-w-xs sm:max-w-md lg:max-w-xl truncate" title={analysisData.projectName}>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  <span className="font-mono font-semibold truncate whitespace-nowrap">{analysisData.projectName}</span>
                </span>
                <span className="flex items-center gap-1.5 px-1 text-muted whitespace-nowrap shrink-0">
                  <FileCode className="h-3.5 w-3.5 text-brand shrink-0" />
                  <span><strong className="text-foreground font-mono">{analysisData.scannedFilesCount}</strong> files</span>
                </span>
                <span className="h-3 w-px bg-border hidden sm:block shrink-0" />
                <span className="flex items-center gap-1.5 px-1 text-muted whitespace-nowrap shrink-0">
                  <Database className="h-3.5 w-3.5 text-violet-500 shrink-0" />
                  <span><strong className="text-foreground font-mono">{analysisData.schema?.tables?.length || 0}</strong> tables</span>
                </span>
                <span className="h-3 w-px bg-border hidden sm:block shrink-0" />
                {(() => {
                  const apisCount = getApiServicesCount(analysisData);
                  return (
                    <>
                      <button
                        onClick={() => setShowApiBreakdown(true)}
                        className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-500/[0.08] hover:bg-violet-500/[0.16] border border-violet-500/20 hover:border-violet-500/40 text-violet-700 dark:text-violet-300 transition-all cursor-pointer group whitespace-nowrap shrink-0"
                        title={`${apisCount} Discovered Backend APIs — Click to inspect which API has how many endpoints and all endpoint names`}
                      >
                        <Cpu className="h-3.5 w-3.5 text-violet-500 dark:text-violet-400 shrink-0 group-hover:scale-110 transition-transform" />
                        <span><strong className="text-violet-700 dark:text-violet-400 font-mono">{apisCount}</strong> {apisCount === 1 ? 'API' : 'APIs'}</span>
                        <ChevronRight className="h-2.5 w-2.5 text-violet-400/60 group-hover:text-violet-400 group-hover:translate-x-0.5 transition-all" />
                      </button>
                      <span className="h-3 w-px bg-border hidden sm:block shrink-0" />
                      {(() => {
                        const subdomainsList = (() => {
                          const set = new Set();
                          const add = (s) => {
                            if (!s || typeof s !== 'string') return;
                            let clean = s.toLowerCase().trim().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0];
                            if (clean.startsWith('www.')) clean = clean.slice(4);
                            if (clean) set.add(clean);
                          };
                          if (Array.isArray(analysisData.crawlerTelemetry?.subdomains)) {
                            analysisData.crawlerTelemetry.subdomains.forEach(add);
                          }
                          if (Array.isArray(analysisData.subdomains)) {
                            analysisData.subdomains.forEach(add);
                          }
                          if (Array.isArray(analysisData.techStack?.backend?.subdomains)) {
                            analysisData.techStack.backend.subdomains.forEach(add);
                          }
                          if (Array.isArray(analysisData.crawlerTelemetry?.techStack?.backend?.subdomains)) {
                            analysisData.crawlerTelemetry.techStack.backend.subdomains.forEach(add);
                          }
                          if (Array.isArray(analysisData.crawlerTelemetry?.backendDomains)) {
                            analysisData.crawlerTelemetry.backendDomains.forEach(add);
                          }
                          if (Array.isArray(analysisData.openApiSpec?.servers)) {
                            analysisData.openApiSpec.servers.forEach(srv => srv?.url && add(srv.url));
                          }
                          if (Array.isArray(analysisData.openApiSpec?.['x-subdomains'])) {
                            analysisData.openApiSpec['x-subdomains'].forEach(add);
                          }
                          if (Array.isArray(analysisData.infra?.subdomains)) {
                            analysisData.infra.subdomains.forEach(add);
                          }
                          if (Array.isArray(analysisData.code?.endpoints)) {
                            analysisData.code.endpoints.forEach(e => {
                              if (e.subdomain) add(e.subdomain);
                            });
                          }
                          const primaryCandidate = (() => {
                            const candidates = [analysisData.projectPath, analysisData.projectName, analysisData.targetUrl, analysisData.crawlerTelemetry?.targetUrl];
                            for (const c of candidates) {
                              if (c && typeof c === 'string') {
                                try {
                                  const h = new URL(c.startsWith('http') ? c : `https://${c}`).hostname.toLowerCase().replace(/^www\./, '');
                                  if (h && h.includes('.')) return h;
                                } catch { }
                              }
                            }
                            return null;
                          })();
                          if (primaryCandidate) {
                            add(primaryCandidate);
                          }
                          const list = Array.from(set);
                          if (primaryCandidate && list.includes(primaryCandidate)) {
                            return [primaryCandidate, ...list.filter(s => s !== primaryCandidate).sort()];
                          }
                          return list.sort();
                        })();

                        if (subdomainsList.length === 0) return null;

                        const statusMap = analysisData.subdomainStatusMap || analysisData.crawlerTelemetry?.subdomainStatusMap || {};
                        const liveSet = new Set(analysisData.liveSubdomains || analysisData.crawlerTelemetry?.liveSubdomains || []);
                        const primaryCandidateHost = (() => {
                          const candidates = [analysisData.projectPath, analysisData.projectName, analysisData.targetUrl, analysisData.crawlerTelemetry?.targetUrl];
                          for (const c of candidates) {
                            if (c && typeof c === 'string') {
                              try {
                                const h = new URL(c.startsWith('http') ? c : `https://${c}`).hostname.toLowerCase().replace(/^www\./, '');
                                if (h && h.includes('.')) return h;
                              } catch { }
                            }
                          }
                          return subdomainsList[0] || null;
                        })();
                        const liveCount = subdomainsList.filter(s => liveSet.has(s) || statusMap[s] === 'live' || s === primaryCandidateHost).length;
                        const histCount = Math.max(0, subdomainsList.length - liveCount);

                        return (
                          <>
                            <button
                              onClick={() => setShowSubdomainsModal(true)}
                              className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 dark:bg-indigo-500/[0.08] dark:hover:bg-indigo-500/15 dark:border-indigo-500/20 hover:dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-400 whitespace-nowrap shrink-0 transition-all cursor-pointer group"
                              title={`Discovered Subdomains (${subdomainsList.length}${histCount > 0 ? `: ${liveCount} Live · ${histCount} Historical` : ''}):\n${subdomainsList.slice(0, 15).join('\n')}${subdomainsList.length > 15 ? `\n...and ${subdomainsList.length - 15} more` : ''}\n\nClick to view and search the full subdomains list with Live & Historical tags.`}
                            >
                              <Globe className="h-3 w-3 text-indigo-600 dark:text-indigo-400 shrink-0 group-hover:scale-110 transition-transform" />
                              <span className="text-[11px] font-mono font-bold">
                                {subdomainsList.length} {subdomainsList.length === 1 ? 'Subdomain' : 'Subdomains'}
                                {histCount > 0 ? (
                                  <span className="text-indigo-900/80 dark:text-indigo-300 font-normal ml-1">
                                    ({liveCount} Live · {histCount} Hist)
                                  </span>
                                ) : subdomainsList.length <= 4 ? (
                                  <span className="text-indigo-900/80 dark:text-indigo-300 font-normal ml-1">({subdomainsList.join(', ')})</span>
                                ) : (
                                  <span className="text-indigo-900/80 dark:text-indigo-300 font-normal ml-1">({subdomainsList.slice(0, 3).join(', ')} +{subdomainsList.length - 3})</span>
                                )}
                              </span>
                            </button>
                            <span className="h-3 w-px bg-border hidden sm:block shrink-0" />
                          </>
                        );
                      })()}
                    </>
                  );
                })()}
                {analysisData.crawlerTelemetry ? (
                  (() => {
                    const actualEpsCount = Math.max(
                      analysisData.code?.endpoints?.length || 0,
                      analysisData.endpoints?.length || 0
                    );
                    const deepCount = Math.max(
                      actualEpsCount,
                      analysisData.crawlerTelemetry.deepCrawlCount || 0,
                      analysisData.crawlerTelemetry.totalEndpointsCount || 0
                    );
                    const rawNormalCount = analysisData.crawlerTelemetry.normalCrawlCount ?? analysisData.code?.endpoints?.filter(e => !e.isLazyLoaded).length ?? 0;
                    const normalCount = deepCount > 0 ? Math.min(rawNormalCount, deepCount) : rawNormalCount;
                    return (
                  <>
                    <span className="flex items-center gap-1.5 px-1 text-muted whitespace-nowrap shrink-0" title="Normal Crawl: Baseline API endpoints discovered in entry bundles">
                      <CheckCircle2 className="h-3.5 w-3.5 text-cyan-500 shrink-0" />
                      <span>Normal: <strong className="text-cyan-700 dark:text-cyan-400 font-mono">{normalCount}</strong></span>
                    </span>
                    <span className="h-3 w-px bg-border hidden sm:block shrink-0" />
                    <span className="flex items-center gap-1.5 px-1 text-muted whitespace-nowrap shrink-0" title="Deep Crawl: Total API endpoints discovered across all code-split chunks">
                      <Sparkles className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                      <span>Deep: <strong className="text-emerald-700 dark:text-emerald-400 font-mono">{deepCount}</strong> endpoints</span>
                    </span>
                    {(analysisData.techStack?.frontend?.framework || analysisData.crawlerTelemetry?.techStack?.frontend?.framework) && (
                      <>
                        <span className="h-3 w-px bg-border hidden sm:block shrink-0" />
                        <span className="flex items-center gap-1.5 px-1 text-muted whitespace-nowrap shrink-0" title={(analysisData.techStack || analysisData.crawlerTelemetry?.techStack)?.summary}>
                          <Cpu className="h-3.5 w-3.5 text-brand shrink-0" />
                          <span className="text-foreground font-semibold font-mono text-[11px]">
                            {(analysisData.techStack || analysisData.crawlerTelemetry?.techStack)?.frontend?.framework}
                          </span>
                        </span>
                      </>
                    )}
                    {(() => {
                      const ts = analysisData.techStack || analysisData.crawlerTelemetry?.techStack;
                      const cp = analysisData.cloudProvider ||
                        ts?.cloudProvider ||
                        analysisData.crawlerTelemetry?.cloudProvider ||
                        analysisData.crawlerTelemetry?.techStack?.cloudProvider;
                      if (!cp || cp.code === 'unknown') return null;

                      const feCp = ts?.frontend?.cloudProvider || cp.frontend || cp;
                      const beCp = ts?.backend?.cloudProvider || cp.backend || analysisData.crawlerTelemetry?.cloudProvider?.backend;
                      const isMulti = beCp && beCp.code && feCp && feCp.code && beCp.code !== feCp.code && beCp.code !== 'co_hosted' && beCp.code !== 'unknown';

                      return (
                        <>
                          <span className="h-3 w-px bg-border hidden sm:block shrink-0" />
                          <span
                            className="flex items-center gap-1.5 px-1 text-muted cursor-help whitespace-nowrap shrink-0"
                            title={`Frontend: ${feCp?.name || 'Cloud Edge'} (${feCp?.category || 'Edge CDN'}) • Backend: ${beCp?.name || feCp?.name || 'Compute'} (${beCp?.category || 'API Server'}) • Evidence: ${beCp?.evidence?.[0] || feCp?.evidence?.[0] || 'Verified'}`}
                          >
                            <Cloud className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                            <span className="text-foreground font-semibold font-mono text-[11px]">
                              {isMulti ? `${feCp.name.split('(')[0].trim()} / ${beCp.name.split('(')[0].trim()}` : (feCp?.name?.split('(')[0]?.trim() || beCp?.name?.split('(')[0]?.trim() || 'Cloud Infrastructure')}
                            </span>
                          </span>
                        </>
                      );
                    })()}
                  </>
                    );
                  })()
                ) : (
                  <span className="flex items-center gap-1.5 px-1 text-muted whitespace-nowrap shrink-0">
                    <Code2 className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                    <span><strong className="text-foreground font-mono">{analysisData.code?.endpoints?.length || analysisData.endpoints?.length || analysisData.crawlerTelemetry?.totalEndpointsCount || 0}</strong> endpoints</span>
                  </span>
                )}
                <span className="h-3 w-px bg-border hidden sm:block shrink-0" />
                <span className="flex items-center gap-1.5 px-1 text-muted whitespace-nowrap shrink-0">
                  <Activity className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  <span><strong className="text-foreground font-mono">{analysisData.graph?.stats?.totalNodes || 0}</strong> nodes</span>
                </span>
              </div>

              {/* Right: Analysis Action Suite (PDF, Breakdown, Interactive Graph, Export) */}
              <div className="flex items-center gap-2 shrink-0 overflow-x-auto no-scrollbar w-full 2xl:w-auto justify-start 2xl:justify-end py-0.5">
                {(isUrl || analysisData?.isUrlCrawl || analysisData?.crawlerTelemetry) && (
                  <button
                    onClick={() => openAndPrintApiReport(analysisData)}
                    className="btn-primary text-xs py-1.5 px-3 whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-sm"
                    title="Download / Print Discovered Endpoints Assessment PDF Report"
                  >
                    <Printer className="h-3 w-3" />
                    <span>API PDF</span>
                  </button>
                )}

                <button
                  onClick={() => setShowApiBreakdown(true)}
                  className="btn-secondary text-xs py-1.5 px-3 whitespace-nowrap shrink-0 flex items-center gap-1.5 border-violet-500/30 hover:border-violet-500/50 hover:bg-violet-500/10 text-violet-700 dark:text-violet-300 font-medium"
                  title="View which API has how many endpoints and all endpoint names"
                >
                  <Layers className="h-3.5 w-3.5 text-violet-500 dark:text-violet-400" />
                  <span>API Breakdown</span>
                </button>

                <button
                  onClick={() => {
                    setCrawlerProofTab('signals');
                    setShowCrawlerProof(true);
                  }}
                  className="btn-secondary text-xs py-1.5 px-3 whitespace-nowrap shrink-0 flex items-center gap-1.5 border-cyan-500/30 hover:border-cyan-500/50 hover:bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 font-medium cursor-pointer"
                  title="Inspect in-memory AST detection signatures and HTTP header evidence"
                >
                  <Activity className="h-3.5 w-3.5 text-cyan-500 dark:text-cyan-400" />
                  <span>Inspect Signals</span>
                </button>

                <button
                  onClick={() => {
                    setCrawlerProofTab('matrix');
                    setShowCrawlerProof(true);
                  }}
                  className="btn-secondary text-xs py-1.5 px-3 whitespace-nowrap shrink-0 flex items-center gap-1.5 border-emerald-500/30 hover:border-emerald-500/50 hover:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium cursor-pointer"
                  title="Inspect why conventional crawlers show different values and ground-truth parity proof"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
                  <span>Accuracy Proof</span>
                </button>

                {(() => {
                  const legalDocs = analysisData?.legalDocuments || analysisData?.crawlerTelemetry?.legalDocuments;
                  const isWeb = Boolean(
                    analysisData?.isUrlCrawl ||
                    analysisData?.crawlerTelemetry ||
                    (currentPath && (currentPath.startsWith('http://') || currentPath.startsWith('https://')))
                  );
                  const hasAny = Boolean(
                    legalDocs?.hasLegalDocuments ||
                    legalDocs?.privacyPolicy ||
                    legalDocs?.privacy ||
                    legalDocs?.termsOfService ||
                    legalDocs?.termsOfUse ||
                    legalDocs?.terms ||
                    (Array.isArray(legalDocs?.policies) && legalDocs.policies.length > 0) ||
                    !isWeb
                  );
                  const policiesCount = Array.isArray(legalDocs?.policies) ? legalDocs.policies.length : 0;
                  return (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setLegalModalTab('privacy');
                        setShowLegalModal(true);
                      }}
                      className={`btn-secondary text-xs py-1.5 px-3 whitespace-nowrap shrink-0 flex items-center gap-1.5 font-medium cursor-pointer ${hasAny
                        ? "border-emerald-500/30 hover:border-emerald-500/50 hover:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : "border-border hover:border-border-strong hover:bg-surface-raised text-muted hover:text-foreground"
                        }`}
                      title={hasAny ? "View Privacy Policy, Terms of Use / Service, and Organizational Policies in fullscreen" : "Audit Legal Documents: No Privacy Policy, Terms, or Policies detected on origin"}
                    >
                      <Scale className={`h-3.5 w-3.5 ${hasAny ? "text-emerald-500 dark:text-emerald-400" : "text-muted"}`} />
                      <span>Privacy & Terms</span>
                      {policiesCount > 0 && (
                        <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-400 font-mono">+{policiesCount} Policies</span>
                      )}
                      {!hasAny && (
                        <span className="text-[9px] px-1 py-0.2 rounded bg-amber-500/10 border border-amber-500/20 text-amber-500 font-mono">None</span>
                      )}
                    </button>
                  );
                })()}

                {onOpenApiFlow && (
                  <button
                    onClick={onOpenApiFlow}
                    className="btn-secondary text-xs py-1.5 px-3.5 whitespace-nowrap shrink-0 flex items-center gap-1.5 border-cyan-500/40 hover:border-cyan-500/70 hover:bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 font-semibold shadow-sm cursor-pointer"
                    title="View Interactive Visual API Communication & Topology Graph in Fullscreen"
                  >
                    <Workflow className="h-3.5 w-3.5 text-cyan-500 dark:text-cyan-400 animate-pulse" />
                    <span>View Interactive Topology</span>
                  </button>
                )}

                <button
                  onClick={onExport}
                  disabled={!hasAnalysis}
                  className="btn-secondary text-xs py-1.5 px-3 whitespace-nowrap shrink-0 flex items-center gap-1.5 disabled:opacity-40"
                  title="Export Architecture & Blast Radius PDF / Markdown Report"
                >
                  <Download className="h-3.5 w-3.5 text-muted" />
                  <span>Export</span>
                </button>

                <div className="hidden xl:flex items-center gap-1.5 text-[10px] font-mono text-muted pl-2 border-l border-border-subtle whitespace-nowrap shrink-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span>Synced {new Date(analysisData.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {hasAnalysis && (
        <>
          <ApiBreakdownModal
            isOpen={showApiBreakdown}
            onClose={() => setShowApiBreakdown(false)}
            analysisData={analysisData}
            onOpenApiFlow={onOpenApiFlow}
          />

          <SubdomainsModal
            isOpen={showSubdomainsModal}
            onClose={() => setShowSubdomainsModal(false)}
            analysisData={analysisData}
          />
        </>
      )}

      {/* Local-First Authentic Legal Documents (Privacy Policy & Terms of Service) Modal */}
      <LegalDocumentsModal
        isOpen={showLegalModal}
        onClose={() => setShowLegalModal(false)}
        legalDocuments={analysisData?.legalDocuments || analysisData?.crawlerTelemetry?.legalDocuments}
        targetUrl={
          analysisData?.targetUrl ||
          analysisData?.crawlerTelemetry?.targetUrl ||
          (currentPath && currentPath.startsWith('http') ? currentPath : null) ||
          (analysisData?.projectPath && analysisData?.projectPath.startsWith('http') ? analysisData?.projectPath : null) ||
          currentPath ||
          analysisData?.projectPath ||
          analysisData?.projectName
        }
        initialTab={legalModalTab}
      />

      {/* Crawler Accuracy & Trustworthiness Proof Modal */}
      <CrawlerAccuracyProofModal
        isOpen={showCrawlerProof}
        onClose={() => setShowCrawlerProof(false)}
        analysisData={analysisData}
        initialTab={crawlerProofTab}
      />
    </>
  );
}