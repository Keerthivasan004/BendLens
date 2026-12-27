/**
 * BendLens Standalone Sitemap PDF Report Generator
 *
 * Generates a simple, clean, dual-audience (non-technical + technical)
 * print-ready PDF report for any sitemap result (XML, SPA-generated,
 * HTML crawl, RSS/Atom, Archive, or HAR).
 *
 * 100% offline, zero external dependencies, isolated from apiPdfReportGenerator.js.
 */

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getHostname(urlStr) {
  try {
    return new URL(urlStr).hostname.replace(/^www\./i, '');
  } catch {
    return String(urlStr || 'Website');
  }
}

function humanizeSegment(seg) {
  const clean = decodeSafe(seg).replace(/^\/+|\/+$/g, '').replace(/[-_]+/g, ' ').trim();
  if (!clean) return 'Home Page';
  return clean.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

function decodeSafe(str) {
  try {
    return decodeURIComponent(str);
  } catch {
    return String(str || '');
  }
}

function getReadablePageName(u) {
  if (u?.title && String(u.title).trim()) {
    return String(u.title).trim();
  }
  const rawPath = String(u?.path || '/');
  if (rawPath === '/' || rawPath === '') return 'Home Page';
  const parts = rawPath.split('/').filter(Boolean);
  if (parts.length === 0) return 'Home Page';
  // Show up to the last 2–3 meaningful segments as breadcrumbs
  const tail = parts.slice(-3).map((p) => {
    if (p.startsWith(':') || p.startsWith('[')) return `Dynamic (${p})`;
    if (p === '*') return 'Any Page';
    return humanizeSegment(p);
  });
  return tail.join(' › ');
}

function getFriendlySectionTitle(section) {
  if (!section || section === '/') return 'Home & Top-Level Pages';
  return humanizeSegment(section);
}

function getFriendlySourceLabel(u) {
  if (u?.isDynamic) return 'Template';
  const method = String(u?.discoveryMethod || '').toLowerCase();
  if (method === 'xml-sitemap') return 'Official Sitemap';
  if (method === 'spa-bundle') return 'App Route';
  if (method === 'html-crawl') return 'Page Link';
  if (method === 'feed') return 'News / RSS';
  if (method === 'wayback-cdx') return 'Public Archive';
  if (method === 'har-page') return 'Visited Page';
  if (method === 'har-html-link') return 'Page Link';
  if (method === 'har-referer') return 'App Navigation';
  if (method === 'har-redirect') return 'Redirect';
  return 'Web Page';
}

function getFriendlySourceType(type) {
  const t = String(type || '').toLowerCase();
  if (t === 'urlset') return 'Sitemap File (XML)';
  if (t === 'index') return 'Sitemap Directory (Index)';
  if (t === 'txt') return 'Text Sitemap';
  if (t === 'feed') return 'RSS / Atom Feed';
  if (t === 'spa-bundle') return 'Website App Bundle (JS)';
  if (t === 'html-crawl') return 'Live Page Links';
  if (t === 'archive-cdx') return 'Internet Archive Index';
  if (t === 'har-pages') return 'Browser Recording (.har)';
  if (t === 'error') return 'Unavailable / Skipped';
  return String(type || 'Source');
}

function getFriendlyDate(raw) {
  if (!raw) return 'Not listed';
  const s = String(raw).trim();
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) {
    const d = new Date(`${isoMatch[1]}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
    }
  }
  return s.slice(0, 16);
}

const STATUS_BADGE_MAP = {
  found: { label: 'Official Sitemap Found', bg: '#ecfdf5', fg: '#065f46', bd: '#a7f3d0' },
  spa_generated: { label: 'Mapped from Website App', bg: '#eef2ff', fg: '#3730a3', bd: '#c7d2fe' },
  feed_discovered: { label: 'Mapped from RSS / News Feed', bg: '#f0f9ff', fg: '#075985', bd: '#bae6fd' },
  html_fallback: { label: 'Mapped from Page Links', bg: '#fffbeb', fg: '#92400e', bd: '#fde68a' },
  archive_discovered: { label: 'Mapped from Public Archive', bg: '#f0f9ff', fg: '#075985', bd: '#bae6fd' },
  found_empty: { label: 'Empty Sitemap', bg: '#fffbeb', fg: '#92400e', bd: '#fde68a' },
  not_found: { label: 'No Sitemap Found', bg: '#f8fafc', fg: '#475569', bd: '#cbd5e1' },
  failed: { label: 'Could Not Connect', bg: '#fef2f2', fg: '#991b1b', bd: '#fecaca' }
};

function buildPlainEnglishSummary(result, urls, siteName) {
  const count = urls.length.toLocaleString();
  const sectionCount = (result?.sections || []).length;
  const stats = result?.stats || {};
  const status = result?.status;
  const seconds = result?.durationMs ? `${(result.durationMs / 1000).toFixed(1)} seconds` : 'a moment';

  if (urls.length === 0) {
    return `We checked <strong>${esc(siteName)}</strong> but could not find any publicly readable pages or sitemap files. If the website requires a login or blocks automated tools, you can record a <code>.har</code> file in your browser and import it inside BendLens.`;
  }

  let howFound = 'from its published website files';
  if (stats.fromHar) {
    howFound = 'from the browser recording (.har file) you imported locally';
  } else if (status === 'found') {
    howFound = `from its <strong>official sitemap directory</strong> (${Number(stats.totalSitemaps || 0).toLocaleString()} file${stats.totalSitemaps === 1 ? '' : 's'} checked)`;
  } else if (status === 'spa_generated') {
    howFound = `directly from the website's live app code (because this site does not publish an official <code>sitemap.xml</code> file)`;
  } else if (status === 'feed_discovered') {
    howFound = 'from its public news/RSS feed (no official <code>sitemap.xml</code> was published)';
  } else if (status === 'html_fallback') {
    howFound = 'by following public links on the website (no official <code>sitemap.xml</code> was published)';
  } else if (status === 'archive_discovered') {
    howFound = 'from the public Internet Archive index (the live site did not expose a readable sitemap)';
  }

  const parts = [
    `This report lists <strong>${count} unique page${urls.length === 1 ? '' : 's'}</strong> on <strong>${esc(siteName)}</strong>, grouped into <strong>${sectionCount} main section${sectionCount === 1 ? '' : 's'}</strong>. Pages were discovered ${howFound} in <strong>${seconds}</strong>.`
  ];

  if (stats.spaDynamicRoutesCount > 0) {
    parts.push(`<strong>${stats.spaDynamicRoutesCount}</strong> of these entries are reusable page templates (for example, individual course or profile pages whose URL changes per item).`);
  }
  if (stats.truncated) {
    parts.push(`Note: This website is very large, so this report shows the first portion collected within your configured scan limit.`);
  }
  return parts.join(' ');
}

export function generateSitemapReportHtml(result, filteredUrls = null, options = {}) {
  const urls = Array.isArray(filteredUrls) ? filteredUrls : (result?.urls || []);
  const maxPrintRows = Math.max(100, Number(options.maxPrintRows) || 5000);
  const printableUrls = urls.slice(0, maxPrintRows);
  const isPrintCapped = urls.length > printableUrls.length;

  const targetOrigin = result?.canonicalOrigin || result?.targetUrl || 'Website';
  const siteName = getHostname(targetOrigin);
  const badge = STATUS_BADGE_MAP[result?.status] || STATUS_BADGE_MAP.not_found;
  const stats = result?.stats || {};
  const generatedDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  const generatedTime = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit'
  });
  const durationLabel = result?.durationMs ? `${(result.durationMs / 1000).toFixed(1)}s` : '—';
  const plainSummary = buildPlainEnglishSummary(result, urls, siteName);

  // Build section distribution bars (from filtered URLs so numbers always match!)
  const secCountMap = new Map();
  for (const u of urls) {
    const key = u.section || '/';
    secCountMap.set(key, (secCountMap.get(key) || 0) + 1);
  }
  const sortedSections = Array.from(secCountMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const topSections = sortedSections.slice(0, 10);
  const maxSectionCount = Math.max(1, ...topSections.map((s) => s.count));
  const totalForPct = Math.max(1, urls.length);

  const sectionBarsHtml = topSections.length > 0
    ? topSections.map((sec) => {
        const pctWidth = Math.max(2, Math.round((sec.count / maxSectionCount) * 100));
        const sharePct = ((sec.count / totalForPct) * 100).toFixed(sec.count / totalForPct >= 0.01 ? 0 : 1);
        return `
          <div class="bar-row">
            <div class="bar-label">
              <span class="bar-title">${esc(getFriendlySectionTitle(sec.name))}</span>
              <span class="bar-path">${esc(sec.name)}</span>
            </div>
            <div class="bar-track"><div class="bar-fill" style="width:${pctWidth}%"></div></div>
            <div class="bar-stats"><strong>${sec.count.toLocaleString()}</strong> <span class="muted">(${sharePct}%)</span></div>
          </div>`;
      }).join('')
    : '<p class="muted">No sections available.</p>';

  // Group printable URLs cleanly by section for easy reading!
  const grouped = new Map();
  for (const u of printableUrls) {
    const key = u.section || '/';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(u);
  }
  const orderedGroups = Array.from(grouped.entries())
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));

  let runningIndex = 0;
  const groupedDirectoryHtml = orderedGroups.length > 0
    ? orderedGroups.map(([secName, items]) => {
        const rows = items.map((u) => {
          runningIndex++;
          const friendlyTitle = getReadablePageName(u);
          const sourceLabel = getFriendlySourceLabel(u);
          return `
            <tr>
              <td class="col-num muted">${runningIndex}</td>
              <td class="col-page">
                <div class="page-title">${esc(friendlyTitle)}</div>
                <a class="page-url" href="${esc(u.loc)}">${esc(u.loc)}</a>
              </td>
              <td class="col-date">${esc(getFriendlyDate(u.lastmod))}</td>
              <td class="col-type"><span class="type-pill ${u.isDynamic ? 'pill-amber' : ''}">${esc(sourceLabel)}</span></td>
            </tr>`;
        }).join('');

        return `
          <div class="group-block">
            <div class="group-header">
              <span class="group-name">${esc(getFriendlySectionTitle(secName))}</span>
              <span class="group-meta">${items.length.toLocaleString()} page${items.length === 1 ? '' : 's'} &middot; <code>${esc(secName)}</code></span>
            </div>
            <table class="dir-table">
              <thead>
                <tr>
                  <th class="col-num">#</th>
                  <th class="col-page">Page Name &amp; Link</th>
                  <th class="col-date">Last Updated</th>
                  <th class="col-type">Type</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </div>`;
      }).join('')
    : '<div class="empty-box">No pages were found to list in this report.</div>';

  // Technical appendix: source files table
  const sitemaps = result?.sitemaps || [];
  const techSourcesHtml = sitemaps.length > 0
    ? sitemaps.slice(0, 150).map((sm) => `
        <tr>
          <td class="mono break">${esc(sm.url)}${sm.error ? `<div class="err-note">${esc(sm.error)}</div>` : ''}</td>
          <td>${esc(getFriendlySourceType(sm.type))}</td>
          <td class="mono center">${esc(sm.status || '—')}</td>
          <td class="mono right">${sm.type === 'index' ? `${sm.childCount} child` : Number(sm.urlCount || 0).toLocaleString()}</td>
          <td class="mono right">${formatBytes(sm.sizeBytes)}</td>
        </tr>`).join('')
    : '<tr><td colspan="5" class="center muted">No source files recorded.</td></tr>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(siteName)} — Website Sitemap Report</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm 12mm 16mm 12mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 28px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 11px;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      background: #eef2ff;
      border: 1px solid #c7d2fe;
      border-radius: 10px;
      padding: 10px 16px;
      margin-bottom: 20px;
      font-size: 11.5px;
      color: #1e293b;
    }
    .print-bar button {
      background: #4f46e5;
      color: #ffffff;
      border: none;
      border-radius: 8px;
      padding: 8px 16px;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    @media print {
      body { padding: 0; }
      .print-bar { display: none !important; }
      .page-break { page-break-before: always; break-before: page; }
      .group-header { page-break-after: avoid; break-after: avoid; }
      tr { page-break-inside: avoid; break-inside: avoid; }
      .avoid-break { page-break-inside: avoid; break-inside: avoid; }
    }

    /* Header */
    .report-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 14px;
      border-bottom: 2px solid #4f46e5;
      margin-bottom: 16px;
    }
    .eyebrow {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #4f46e5;
      margin-bottom: 4px;
    }
    h1 {
      margin: 0;
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #0f172a;
      word-break: break-word;
    }
    .origin-sub {
      margin-top: 2px;
      font-size: 11px;
      color: #64748b;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .header-meta {
      text-align: right;
      flex-shrink: 0;
      font-size: 10.5px;
      color: #475569;
    }
    .status-pill {
      display: inline-block;
      padding: 4px 11px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      background: ${badge.bg};
      color: ${badge.fg};
      border: 1px solid ${badge.bd};
      margin-bottom: 6px;
    }

    /* Plain-English Summary */
    .summary-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-left: 4px solid #4f46e5;
      border-radius: 0 10px 10px 0;
      padding: 12px 15px;
      margin-bottom: 16px;
    }
    .summary-title {
      font-size: 11px;
      font-weight: 800;
      color: #1e293b;
      margin-bottom: 4px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .summary-box p {
      margin: 0 0 6px 0;
      font-size: 11.5px;
      color: #334155;
      line-height: 1.55;
    }
    .summary-box p:last-child { margin-bottom: 0; }
    .summary-tip {
      font-size: 10px !important;
      color: #64748b !important;
      font-style: italic;
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 10px;
      background: #e2e8f0;
      color: #1e293b;
      padding: 1px 4px;
      border-radius: 4px;
    }

    /* 4 Simple KPI Cards */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 18px;
    }
    .kpi-card {
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 11px 12px;
      background: #ffffff;
    }
    .kpi-label {
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #64748b;
      margin-bottom: 4px;
    }
    .kpi-val {
      font-size: 20px;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.15;
    }
    .kpi-desc {
      margin-top: 3px;
      font-size: 9.5px;
      color: #64748b;
    }

    /* Section Headings */
    h2 {
      font-size: 14px;
      font-weight: 800;
      color: #0f172a;
      margin: 18px 0 4px 0;
    }
    .h2-sub {
      font-size: 10.5px;
      color: #64748b;
      margin: 0 0 10px 0;
    }

    /* Visual Bar Chart */
    .bars-wrap {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px 14px;
      background: #f8fafc;
      margin-bottom: 18px;
    }
    .bar-row {
      display: grid;
      grid-template-columns: 185px 1fr 82px;
      align-items: center;
      gap: 10px;
      margin-bottom: 7px;
    }
    .bar-row:last-child { margin-bottom: 0; }
    .bar-label {
      overflow: hidden;
      line-height: 1.25;
    }
    .bar-title {
      display: block;
      font-size: 10.5px;
      font-weight: 700;
      color: #1e293b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .bar-path {
      display: block;
      font-size: 9px;
      color: #64748b;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .bar-track {
      height: 10px;
      background: #e2e8f0;
      border-radius: 999px;
      overflow: hidden;
    }
    .bar-fill {
      height: 100%;
      background: #4f46e5;
      border-radius: 999px;
    }
    .bar-stats {
      text-align: right;
      font-size: 10px;
      color: #1e293b;
      white-space: nowrap;
    }

    /* Grouped Page Directory */
    .group-block {
      margin-bottom: 16px;
    }
    .group-header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      padding: 7px 10px;
      background: #eef2ff;
      border: 1px solid #c7d2fe;
      border-bottom: none;
      border-radius: 8px 8px 0 0;
    }
    .group-name {
      font-size: 11.5px;
      font-weight: 800;
      color: #312e81;
    }
    .group-meta {
      font-size: 9.5px;
      color: #4338ca;
    }
    .dir-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9.5px;
      margin: 0;
    }
    thead { display: table-header-group; }
    .dir-table th {
      background: #f8fafc;
      color: #475569;
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      text-align: left;
      padding: 5px 8px;
      border: 1px solid #cbd5e1;
    }
    .dir-table td {
      padding: 6px 8px;
      border: 1px solid #e2e8f0;
      vertical-align: top;
    }
    .dir-table tbody tr:nth-child(even) { background: #fcfdff; }
    .col-num { width: 32px; text-align: right; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .col-page { width: auto; }
    .col-date { width: 88px; white-space: nowrap; color: #475569; }
    .col-type { width: 104px; white-space: nowrap; }
    .page-title {
      font-size: 10px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 1px;
    }
    .page-url {
      display: block;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 8.5px;
      color: #4f46e5;
      text-decoration: none;
      word-break: break-all;
    }
    .type-pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 8.5px;
      font-weight: 700;
      background: #f1f5f9;
      color: #334155;
      border: 1px solid #cbd5e1;
    }
    .pill-amber {
      background: #fffbeb;
      color: #92400e;
      border-color: #fde68a;
    }

    /* Technical Appendix */
    .tech-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9px;
      margin-top: 8px;
    }
    .tech-table th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 700;
      text-align: left;
      padding: 6px 7px;
      border: 1px solid #cbd5e1;
      text-transform: uppercase;
      font-size: 8px;
    }
    .tech-table td {
      padding: 5px 7px;
      border: 1px solid #e2e8f0;
      vertical-align: top;
    }
    .tech-table tbody tr:nth-child(even) { background: #f8fafc; }
    .glossary {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 12px;
    }
    .glossary-item {
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 9px 11px;
      background: #f8fafc;
      font-size: 9.5px;
      color: #334155;
    }
    .glossary-item strong {
      display: block;
      color: #0f172a;
      margin-bottom: 2px;
      font-size: 10px;
    }
    .notice-bar {
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #92400e;
      border-radius: 8px;
      padding: 8px 12px;
      font-size: 10px;
      margin-bottom: 12px;
    }
    .empty-box {
      padding: 18px;
      border: 1px dashed #cbd5e1;
      border-radius: 8px;
      text-align: center;
      color: #64748b;
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .break { word-break: break-all; }
    .center { text-align: center; }
    .right { text-align: right; white-space: nowrap; }
    .muted { color: #64748b; }
    .err-note { color: #b91c1c; font-size: 8.5px; margin-top: 2px; }
    .footer {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <div>
      <strong>Ready to Save as PDF:</strong> In the print dialog, set Destination to <em>"Save as PDF"</em>.
    </div>
    <button onclick="window.print()">Download / Save as PDF</button>
  </div>

  <!-- Executive Header -->
  <header class="report-header">
    <div>
      <div class="eyebrow">Website Sitemap Report · BendLens</div>
      <h1>${esc(siteName)}</h1>
      <div class="origin-sub">${esc(targetOrigin)}</div>
    </div>
    <div class="header-meta">
      <div class="status-pill">${esc(badge.label)}</div>
      <div>${esc(generatedDate)} at ${esc(generatedTime)}</div>
      <div>Scan time: <strong>${esc(durationLabel)}</strong></div>
    </div>
  </header>

  <!-- Plain-English Summary -->
  <section class="summary-box avoid-break">
    <div class="summary-title">Summary at a Glance</div>
    <p>${plainSummary}</p>
    <p class="summary-tip">What is a sitemap? It is a table of contents for a website — showing every main section and page so both teams and search engines (like Google) can understand the site structure easily.</p>
  </section>

  <!-- 4 Simple Highlight Cards -->
  <section class="kpi-grid avoid-break">
    <div class="kpi-card">
      <div class="kpi-label">Pages Listed</div>
      <div class="kpi-val">${urls.length.toLocaleString()}</div>
      <div class="kpi-desc">Unique web pages in this report</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Main Sections</div>
      <div class="kpi-val">${sortedSections.length.toLocaleString()}</div>
      <div class="kpi-desc">Top-level areas of the website</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Deepest Level</div>
      <div class="kpi-val">${Number(stats.maxDepth || 0)}</div>
      <div class="kpi-desc">Steps deep from the homepage</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Search Guide</div>
      <div class="kpi-val">${result?.robotsTxt?.found ? 'Found' : 'Missing'}</div>
      <div class="kpi-desc"><code>robots.txt</code> file status</div>
    </div>
  </section>

  <!-- Visual Section Breakdown -->
  <section class="avoid-break">
    <h2>How the Website Is Organized</h2>
    <p class="h2-sub">Top ${topSections.length} section${topSections.length === 1 ? '' : 's'} by number of pages discovered.</p>
    <div class="bars-wrap">${sectionBarsHtml}</div>
  </section>

  <!-- Grouped Page Directory -->
  <section>
    <h2>Website Page Directory</h2>
    <p class="h2-sub">Pages are grouped by section with readable titles and direct clickable links (${printableUrls.length.toLocaleString()} page${printableUrls.length === 1 ? '' : 's'}).</p>
    ${isPrintCapped ? `<div class="notice-bar">To keep PDF printing smooth, this directory displays the first <strong>${maxPrintRows.toLocaleString()}</strong> pages of <strong>${urls.length.toLocaleString()}</strong>. Use CSV, JSON, or XML export in BendLens for the full raw list.</div>` : ''}
    ${groupedDirectoryHtml}
  </section>

  <!-- Technical Appendix for Developers & SEO -->
  <section class="page-break">
    <div class="eyebrow">Technical Appendix · For Developers &amp; SEO Teams</div>
    <h2 style="margin-top:2px;">Source Files &amp; Discovery Metadata</h2>
    <p class="h2-sub">
      Exact files and feeds inspected during this scan
      (${sitemaps.length.toLocaleString()} source${sitemaps.length === 1 ? '' : 's'}${sitemaps.length > 150 ? ', showing first 150' : ''}).
      ${result?.robotsTxt?.url ? ` Search guide URL: <code>${esc(result.robotsTxt.url)}</code> (${(result.robotsTxt.sitemaps || []).length} sitemap link${(result.robotsTxt.sitemaps || []).length === 1 ? '' : 's'} declared).` : ''}
    </p>
    <table class="tech-table">
      <thead>
        <tr>
          <th>Source URL</th>
          <th>Source Type</th>
          <th class="center">HTTP</th>
          <th class="right">Entries</th>
          <th class="right">Size</th>
        </tr>
      </thead>
      <tbody>${techSourcesHtml}</tbody>
    </table>

    <h2 style="margin-top:20px;">Quick Glossary (Plain English)</h2>
    <div class="glossary avoid-break">
      <div class="glossary-item">
        <strong>Official Sitemap (<code>sitemap.xml</code>)</strong>
        A machine-readable file published by the website owner that lists pages for Google, Bing, and other search engines.
      </div>
      <div class="glossary-item">
        <strong>Search Guide (<code>robots.txt</code>)</strong>
        A small public file at the root of a site that tells search engines where to find the sitemap and which folders not to index.
      </div>
      <div class="glossary-item">
        <strong>App Route vs. Page Link</strong>
        Modern web apps often don't ship a static XML sitemap. BendLens reads the site's live routes or public links to build this map.
      </div>
      <div class="glossary-item">
        <strong>Template Page</strong>
        A URL pattern containing placeholders (like <code>:id</code>) that generates many similar pages dynamically (e.g., course or profile pages).
      </div>
      <div class="glossary-item">
        <strong>Page Depth</strong>
        How many folder levels deep a page sits from the homepage (<code>/</code> = depth 0, <code>/pricing</code> = depth 1, <code>/blog/post-1</code> = depth 2).
      </div>
      <div class="glossary-item">
        <strong>Using the XML Export</strong>
        If this site did not have an official sitemap, click <strong>XML</strong> in BendLens to download a ready-to-upload <code>sitemap.xml</code> for Google Search Console.
      </div>
    </div>
  </section>

  <footer class="footer">
    <span>Generated locally by BendLens · 100% Private (No cloud upload)</span>
    <span>${esc(siteName)} · ${urls.length.toLocaleString()} pages · ${esc(generatedDate)}</span>
  </footer>

  <script>
    window.addEventListener('load', function () {
      setTimeout(function () {
        try { window.print(); } catch (e) {}
      }, 300);
    });
  </script>
</body>
</html>`;
}

export function openAndPrintSitemapPdf(result, filteredUrls = null, options = {}) {
  const html = generateSitemapReportHtml(result, filteredUrls, options);
  const popup = window.open('', '_blank', 'width=1050,height=850');
  if (popup && popup.document) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    return { mode: 'print_window' };
  }

  // Fallback if browser blocks popups: download standalone print-ready HTML
  const slug = getHostname(result?.canonicalOrigin || result?.targetUrl || 'sitemap').replace(/[^a-z0-9.-]/gi, '_');
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}-sitemap-report.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { mode: 'html_fallback' };
}
