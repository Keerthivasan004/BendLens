/**
 * Centralized API & Endpoints Breakdown Helper for BendLens
 * Computes:
 * 1. Which API has how many endpoints (distribution, method breakdown, risk).
 * 2. What are the endpoint names, methods, paths, and handlers for each API.
 * Supports grouping by:
 * - 'resource' (Default: semantic resource/path prefix, e.g. /api/auth, /api/users, /wp-json/wp/v2)
 * - 'controller' / 'module' (Source file or controller, e.g. auth_service.py, controllers/userController.js)
 * - 'kind' (Architectural kind, e.g. AUTH, STORAGE, REST, ADMIN, WEBHOOK, SYSTEM)
 * - 'gateway' (Discovered microservice domain or gateway origin)
 */

function capitalize(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function formatResourceName(resourceKey) {
  if (!resourceKey) return 'General API';

  // Specific canonical naming
  const lower = resourceKey.toLowerCase().replace(/^\/+|\/+$/g, '');
  if (lower === 'root') return 'Tenant & Gateway Service API';
  if (lower === 'api-2.0' || lower === 'api_2.0' || lower === 'api2.0') return 'Core Enterprise REST API (v2.0)';
  if (lower === 'api-1.0' || lower === 'api_1.0' || lower === 'api1.0') return 'Core Enterprise REST API (v1.0)';
  if (lower === 'api') return 'Core Gateway API';
  if (lower === 'auth' || lower === 'login' || lower.startsWith('oauth')) return 'Authentication & Identity API';
  if (lower === 'contact' || lower === 'contact-us' || lower === 'inquiry' || lower === 'leads') return 'Contact & Inquiries API';
  if (lower === 'about' || lower === 'about-us') return 'Company Information & About API';
  if (lower === 'process') return 'Operations & Process API';
  if (lower === 'terms' || lower === 'terms-conditions' || lower === 'terms-of-service' || lower === 'privacy' || lower === 'privacy-policy') return 'Legal & Compliance API';
  if (lower === 'users' || lower === 'user' || lower === 'profile' || lower === 'profiles') return 'User & Account Management API';
  if (lower === 'orders' || lower === 'order') return 'Order Processing API';
  if (lower === 'products' || lower === 'product' || lower === 'items') return 'Product Catalog API';
  if (lower === 'checkout' || lower === 'cart') return 'Checkout & Cart API';
  if (lower === 'payments' || lower === 'payment' || lower === 'billing' || lower === 'invoices') return 'Payments & Billing API';
  if (lower === 'admin' || lower === 'governance') return 'Administrative Operations API';
  if (lower === 'health' || lower === 'ping' || lower === 'status' || lower === 'metrics') return 'Health & Diagnostics API';
  if (lower === 'notifications' || lower === 'notification' || lower === 'alerts') return 'Notifications & Messaging API';
  if (lower === 'analytics' || lower === 'telemetry') return 'Analytics & Reporting API';
  if (lower === 'ai' || lower === 'copilot' || lower === 'llm' || lower === 'chat' || lower === 'genai' || lower === 'agent' || lower === 'assistant') return 'AI & Copilot Orchestration API';
  if (lower === 'quiz' || lower === 'assessment' || lower === 'assessments') return 'Quiz & Assessments API';
  if (lower === 'placement' || lower === 'placements' || lower === 'jobs' || lower === 'tpo') return 'Career & Placements API';
  if (lower === 'events' || lower === 'calendar') return 'Events & Scheduling API';
  if (lower === 'storage' || lower === 'files' || lower === 'media' || lower === 'upload') return 'Storage & Asset Delivery API';
  if (lower === 'webhooks' || lower === 'webhook' || lower === 'callbacks') return 'Event Webhooks API';
  if (lower === 'graphql') return 'GraphQL Gateway API';
  if (lower === 'courses' || lower === 'course' || lower === 'curriculum') return 'Course Catalog & Curriculum API';
  if (lower === 'instructors' || lower === 'teaching' || lower === 'teach') return 'Instructor & Teaching API';
  if (lower === 'organizations' || lower === 'organization' || lower === 'business') return 'Enterprise & Organization API';
  if (lower === 'discovery-units' || lower === 'search' || lower === 'search-suggestions') return 'Search & Course Discovery API';
  if (lower === 'reviews' || lower === 'feedback') return 'Course Reviews & Ratings API';

  // WordPress namespaces
  if (lower.startsWith('wp/v2') || lower.startsWith('wp-json/wp/v2')) return 'WordPress Core API (wp/v2)';
  if (lower.includes('wc/v3') || lower.includes('woocommerce')) return 'WooCommerce REST API (wc/v3)';
  if (lower.includes('/')) {
    const [ns, ver] = lower.split('/');
    const nsTitle = ns.split(/[-_]+/).filter(Boolean).map(capitalize).join(' ');
    return `${nsTitle} API (${ver.toLowerCase()})`;
  }

  // General fallback: convert hyphen/underscore to title case
  const words = resourceKey
    .replace(/^api\//i, '')
    .replace(/^v[0-9]+\//i, '')
    .split(/[-_/]+/)
    .filter(Boolean)
    .map(w => capitalize(w));

  return words.length > 0 ? `${words.join(' ')} API` : 'Core Resource API';
}

function extractSemanticResourceKey(endpoint) {
  // 1. If explicit tag is provided (e.g. from OpenAPI / Swagger / crawler)
  if (Array.isArray(endpoint.tags) && endpoint.tags.length > 0) {
    const rawTag = endpoint.tags[0];
    if (rawTag && rawTag !== 'General' && rawTag !== 'default') {
      return rawTag.toLowerCase();
    }
  }

  let p = (endpoint.path || '').trim();
  if (!p) return 'general';

  // Strip protocol / collision subdomain prefix
  if (p.startsWith('http://') || p.startsWith('https://')) {
    try {
      p = new URL(p).pathname;
    } catch {
      p = '/' + p.split('/').slice(3).join('/');
    }
  } else if (p.startsWith('//')) {
    p = '/' + p.slice(2).split('/').slice(1).join('/');
  }

  // Strip query parameters
  p = p.split('?')[0];

  // 2. WordPress REST API namespaces: /wp-json/wp/v2/posts -> wp/v2
  if (p.startsWith('/wp-json/')) {
    const wpParts = p.replace(/^\/wp-json\//, '').split('/').filter(Boolean);
    if (wpParts.length >= 2) {
      return `${wpParts[0]}/${wpParts[1]}`.toLowerCase();
    }
    if (wpParts.length === 1) return wpParts[0].toLowerCase();
  }

  // 3. Remove leading slash
  const clean = p.replace(/^\/+/, '');
  const segments = clean.split('/').filter(Boolean);

  if (segments.length === 0) return 'root';

  // 4. Handle /api/v1/resource or /api/resource or /v1/resource or /api-2.0/resource
  let resourceIdx = 0;
  if (/^api(?:[-_.]?v?[0-9]+(?:\.[0-9]+)*)?$/i.test(segments[0])) {
    resourceIdx = 1;
    if (segments[1] && /^v?[0-9]+(?:\.[0-9]+)*$/i.test(segments[1])) {
      resourceIdx = 2;
    }
  } else if (/^v?[0-9]+(?:\.[0-9]+)*$/i.test(segments[0])) {
    resourceIdx = 1;
  }

  const candidate = segments[resourceIdx] || segments[0];

  // Clean candidate from route parameter markers (e.g. {id}, :id)
  if (candidate.startsWith('{') || candidate.startsWith(':')) {
    return segments[0] || 'general';
  }

  return candidate.toLowerCase();
}

export function canonicalizeSubdomain(sub) {
  if (!sub || typeof sub !== 'string') return null;
  let clean = sub.toLowerCase().trim().replace(/^https?:\/\//i, '').split('/')[0].split(':')[0];
  if (clean.startsWith('www.')) {
    clean = clean.slice(4);
  }
  return clean || null;
}

/**
 * Normalizes an endpoint item into a clean representation.
 */
function normalizeEndpointItem(ep, rawIndex) {
  const method = String(ep.method || 'GET').toUpperCase();
  const routePath = ep.path || '/';
  const name = `${method} ${routePath}`;
  const kind = ep.kind || 'REST';
  const level = ep.level || 'MEDIUM';
  const handler = ep.handler || ep.functionName || '';
  const summary = ep.summary || ep.description || (ep.module ? `Defined in ${ep.module}` : `Endpoint for ${routePath}`);
  const modulePath = ep.module || ep.relativePath || ep.sourceFile || ep.file || ep.filePath || '';
  const isLazyLoaded = Boolean(ep.isLazyLoaded || ep.crawlTier === 'DEEP_LAZY' || ep.crawlTier === 'deep');
  const crawlTier = ep.crawlTier || (isLazyLoaded ? 'deep' : 'normal');
  const routeType = ep.routeType || (ep.isUiRoute ? 'PAGE' : 'API');
  const connectedTables = Array.isArray(ep.connectedTables) ? ep.connectedTables : [];
  let rawSubdomain = ep.subdomain || ep['x-subdomain'] || (ep.origin ? (function () { try { return new URL(ep.origin).hostname; } catch { return null; } })() : null) || null;
  if (!rawSubdomain && typeof ep.path === 'string' && ep.path.startsWith('//')) {
    rawSubdomain = ep.path.slice(2).split('/')[0];
  }
  if (!rawSubdomain && typeof ep.source === 'string') {
    const sm = ep.source.match(/Subdomain\s*\(([^)]+)\)/i);
    if (sm) rawSubdomain = sm[1];
  }
  const subdomain = canonicalizeSubdomain(rawSubdomain);
  const origin = ep.origin || (subdomain ? `https://${subdomain}` : null);

  return {
    id: `ep_${rawIndex}_${method}_${routePath.replace(/[^a-zA-Z0-9]/g, '_')}${subdomain ? `_${subdomain.replace(/[^a-zA-Z0-9]/g, '_')}` : ''}`,
    method,
    path: routePath,
    name,
    kind,
    level,
    handler,
    summary,
    module: modulePath,
    isLazyLoaded,
    crawlTier,
    routeType,
    isUiRoute: ep.isUiRoute === true || routeType === 'PAGE',
    connectedTables,
    subdomain,
    origin,
    parameters: Array.isArray(ep.parameters) ? ep.parameters : []
  };
}

/**
 * Extracts and computes the complete API & Endpoints breakdown.
 *
 * @param {object} analysisData - Project analysis data object (contains code.endpoints or endpoints)
 * @param {string} groupBy - 'auto' | 'resource' | 'controller' | 'kind' | 'gateway'
 * @returns {object} Full Breakdown:
 *   - apis: Array of API Group Objects (with name, totalEndpoints, endpoint names, methodCounts)
 *   - totalApisCount: number
 *   - totalEndpointsCount: number
 *   - averageEndpointsPerApi: number
 *   - methodTotals: { GET, POST, PUT, DELETE, PATCH, OTHER }
 *   - maxEndpointsApi: { name, count }
 *   - minEndpointsApi: { name, count }
 */
export function getApiEndpointsBreakdown(analysisData, groupBy = 'auto') {
  if (!analysisData) {
    return {
      apis: [],
      totalApisCount: 0,
      totalEndpointsCount: 0,
      averageEndpointsPerApi: 0,
      groupBy: 'resource',
      methodTotals: { GET: 0, POST: 0, PUT: 0, DELETE: 0, PATCH: 0, OTHER: 0 },
      maxEndpointsApi: null,
      minEndpointsApi: null
    };
  }

  // Extract raw endpoints
  let rawEndpoints = Array.isArray(analysisData.endpoints) && analysisData.endpoints.length > 0
    ? analysisData.endpoints
    : (Array.isArray(analysisData.code?.endpoints) && analysisData.code.endpoints.length > 0
      ? analysisData.code.endpoints
      : (Array.isArray(analysisData.enrichedEndpoints) && analysisData.enrichedEndpoints.length > 0
        ? analysisData.enrichedEndpoints
        : (Array.isArray(analysisData.crawlerTelemetry?.endpoints) && analysisData.crawlerTelemetry.endpoints.length > 0
          ? analysisData.crawlerTelemetry.endpoints
          : [])));

  // If endpoints are still empty, derive from openApiSpec paths
  if (rawEndpoints.length === 0 && analysisData.openApiSpec?.paths) {
    const derived = [];
    Object.entries(analysisData.openApiSpec.paths).forEach(([routePath, methodsObj]) => {
      if (!methodsObj || typeof methodsObj !== 'object') return;
      ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'].forEach((m) => {
        if (methodsObj[m]) {
          const op = methodsObj[m];
          derived.push({
            path: routePath,
            method: m.toUpperCase(),
            summary: op.summary || op.description || '',
            module: op['x-bundle-source'] || '',
            isLazyLoaded: op['x-lazy-loaded'] === true,
            crawlTier: op['x-crawl-tier'] || 'normal',
            subdomain: op['x-subdomain'] || null,
            origin: op['x-origin'] || null,
            routeType: op['x-route-type'] || 'API',
            isUiRoute: op['x-is-ui-route'] === true
          });
        }
      });
    });
    rawEndpoints = derived;
  }

  if (rawEndpoints.length === 0) {
    return {
      apis: [],
      totalApisCount: 0,
      totalEndpointsCount: 0,
      averageEndpointsPerApi: 0,
      groupBy: 'resource',
      methodTotals: { GET: 0, POST: 0, PUT: 0, DELETE: 0, PATCH: 0, OTHER: 0 },
      maxEndpointsApi: null,
      minEndpointsApi: null
    };
  }

  // Normalize endpoints
  const normalizedEndpoints = rawEndpoints.map((ep, idx) => normalizeEndpointItem(ep, idx));

  const distinctSubdomains = new Set(normalizedEndpoints.map(e => e.subdomain).filter(Boolean));
  if (Array.isArray(analysisData.crawlerTelemetry?.subdomains)) {
    analysisData.crawlerTelemetry.subdomains.forEach(s => s && distinctSubdomains.add(canonicalizeSubdomain(s)));
  }
  if (Array.isArray(analysisData.subdomains)) {
    analysisData.subdomains.forEach(s => s && distinctSubdomains.add(canonicalizeSubdomain(s)));
  }
  if (Array.isArray(analysisData.liveSubdomains)) {
    analysisData.liveSubdomains.forEach(s => s && distinctSubdomains.add(canonicalizeSubdomain(s)));
  }
  if (Array.isArray(analysisData.historicalSubdomains)) {
    analysisData.historicalSubdomains.forEach(s => s && distinctSubdomains.add(canonicalizeSubdomain(s)));
  }
  if (Array.isArray(analysisData.crawlerTelemetry?.backendDomains)) {
    analysisData.crawlerTelemetry.backendDomains.forEach(d => {
      try { distinctSubdomains.add(canonicalizeSubdomain(new URL(d).hostname)); } catch {}
    });
  }
  if (Array.isArray(analysisData.openApiSpec?.servers)) {
    analysisData.openApiSpec.servers.forEach(srv => {
      try { if (srv?.url) distinctSubdomains.add(canonicalizeSubdomain(new URL(srv.url).hostname)); } catch {}
    });
  }
  if (Array.isArray(analysisData.openApiSpec?.['x-subdomains'])) {
    analysisData.openApiSpec['x-subdomains'].forEach(s => s && distinctSubdomains.add(canonicalizeSubdomain(s)));
  }

  // Determine effective groupBy strategy
  let effectiveStrategy = groupBy;
  if (effectiveStrategy === 'auto') {
    const hasAdmin = normalizedEndpoints.some(e => e.path?.includes('/admin'));
    const hasStudent = normalizedEndpoints.some(e => e.path?.includes('/student') || e.path?.includes('/learning') || e.path?.includes('/labs'));
    const hasMentor = normalizedEndpoints.some(e => e.path?.includes('/mentor') || e.path?.includes('/lab-builder') || e.path?.includes('/batch'));
    const hasTpo = normalizedEndpoints.some(e => e.path?.includes('/tpo') || e.path?.includes('/placement'));
    const hasEmployer = normalizedEndpoints.some(e => e.path?.includes('/employer') || (e.path?.includes('/jobs') && !e.path?.includes('/admin/')) || e.path?.includes('/applications'));
    const hasPublic = normalizedEndpoints.some(e => e.path?.includes('/auth') || e.path?.includes('/tracks') || e.path?.includes('/events') || e.path?.includes('/platform'));
    const roleDomainsCount = [hasAdmin, hasStudent, hasMentor, hasTpo, hasEmployer, hasPublic].filter(Boolean).length;
    const hasWpJson = normalizedEndpoints.some(e => e.path?.includes('/wp-json/'));
    const subdomainsWithEndpoints = new Set(normalizedEndpoints.map(e => e.subdomain).filter(Boolean));

    const roleEndpointsCount = normalizedEndpoints.filter(e => {
      const p = (e.path || '').toLowerCase();
      return p.includes('/admin') || p.includes('/student') || p.includes('/learning') || p.includes('/mentor') || p.includes('/tpo') || p.includes('/employer');
    }).length;
    const isAuthenticMultiRolePortal = roleDomainsCount >= 4 && (hasStudent || hasMentor || hasTpo) && (roleEndpointsCount >= 8 && (roleEndpointsCount / (normalizedEndpoints.length || 1) >= 0.20 || normalizedEndpoints.length <= 1500));

    // Precedence:
    // 1. Authentic Multi-Role Portals (e.g. Admin, Student, Mentor, TPO, Employer, Public -> exact 6 Role APIs)
    // 2. Microservice Subdomain Clusters (2..25 subdomains with endpoints)
    // 3. WordPress /wp-json/* namespaces or Semantic Resources (>25 subdomains / tenant meshes)
    if (isAuthenticMultiRolePortal) {
      effectiveStrategy = 'domain';
    } else if (subdomainsWithEndpoints.size > 1 && subdomainsWithEndpoints.size <= 25 && (subdomainsWithEndpoints.size >= roleDomainsCount || subdomainsWithEndpoints.size >= 3)) {
      effectiveStrategy = 'subdomain';
    } else if (hasWpJson) {
      effectiveStrategy = 'resource';
    } else if (subdomainsWithEndpoints.size > 1 && subdomainsWithEndpoints.size <= 25) {
      effectiveStrategy = 'subdomain';
    } else {
      effectiveStrategy = 'resource';
    }
  }

  const groupsMap = new Map(); // key -> { id, name, badge, type, description, endpoints: [] }

  normalizedEndpoints.forEach((ep) => {
    let groupKey = 'general';
    let groupName = 'General API';
    let groupBadge = '/';
    let groupType = 'Resource';
    let groupDescription = '';

    if (effectiveStrategy === 'subdomain') {
      const rawSub = ep.subdomain || (ep.origin ? (function () { try { return new URL(ep.origin).hostname; } catch { return null; } })() : null) || (analysisData.projectName || 'Primary Domain');
      const sub = canonicalizeSubdomain(rawSub) || 'Primary Domain';
      groupKey = sub;
      groupName = `${sub} API`;
      groupBadge = `🌐 ${sub}`;
      groupType = 'Subdomain Gateway';
      groupDescription = `Endpoints discovered across the ${sub} perimeter`;
    } else if (effectiveStrategy === 'controller' || effectiveStrategy === 'module') {
      const mod = ep.module || 'Root Application Module';
      groupKey = mod;
      groupName = mod.split(/[/\\]/).pop() || mod;
      groupBadge = mod;
      groupType = 'Controller / File';
      groupDescription = `Endpoints declared within source module: ${mod}`;
    } else if (effectiveStrategy === 'kind') {
      const k = ep.kind || 'REST';
      groupKey = k;
      groupName = `${k} Architecture`;
      groupBadge = k;
      groupType = 'Protocol / Kind';
      groupDescription = `All endpoints operating under the ${k} architectural pattern`;
    } else if (effectiveStrategy === 'gateway') {
      // Discovered gateways / remote origins
      const originMatch = (ep.path || '').match(/^https?:\/\/([^/]+)/);
      const gw = originMatch ? originMatch[1] : (analysisData.projectName || 'Primary Origin Gateway');
      groupKey = gw;
      groupName = gw;
      groupBadge = gw;
      groupType = 'Gateway Host';
      groupDescription = `Microservice or gateway perimeter host: ${gw}`;
    } else if (effectiveStrategy === 'domain') {
      const lower = (ep.path || '').toLowerCase();
      if (lower.includes('/admin')) {
        groupKey = 'admin';
        groupName = 'Admin Governance API';
        groupBadge = '/api/admin';
        groupType = 'Role Domain';
        groupDescription = 'System administration, user management, audit trails, and DPDP compliance';
      } else if (lower.includes('/student') || lower.includes('/learning') || lower.includes('/labs') || lower.includes('/assessments') || lower.includes('/quiz') || lower.includes('/certificate')) {
        groupKey = 'student';
        groupName = 'Student & Cadet Learning API';
        groupBadge = '/api/student';
        groupType = 'Role Domain';
        groupDescription = 'Curriculum tracks, interactive CTF labs, assessments, and certifications';
      } else if (lower.includes('/mentor') || lower.includes('/lab-builder') || lower.includes('/batch')) {
        groupKey = 'mentor';
        groupName = 'Mentor & Faculty Portal API';
        groupBadge = '/api/mentor';
        groupType = 'Role Domain';
        groupDescription = 'Batch creation, task scheduling, student grading, and challenge authoring';
      } else if (lower.includes('/tpo') || lower.includes('/placement')) {
        groupKey = 'tpo';
        groupName = 'TPO Campus Placement API';
        groupBadge = '/api/tpo';
        groupType = 'Role Domain';
        groupDescription = 'College placement drives, student directory import, and interview rounds';
      } else if (lower.includes('/employer') || lower.includes('/jobs') || lower.includes('/applications') || lower.includes('/candidates')) {
        groupKey = 'employer';
        groupName = 'Employer & ATS Portal API';
        groupBadge = '/api/employer';
        groupType = 'Role Domain';
        groupDescription = 'Job postings, applicant pipeline, resumes, and candidate evaluations';
      } else {
        groupKey = 'core';
        groupName = 'Public & Core Platform API';
        groupBadge = '/api/core';
        groupType = 'Role Domain';
        groupDescription = 'Authentication, OTP dispatch, public landing, AI copilot, and payments';
      }
    } else {
      // Default: 'resource' (Semantic Resource Group)
      const resKey = extractSemanticResourceKey(ep);
      groupKey = resKey;
      groupName = formatResourceName(resKey);
      groupBadge = (ep.path && ep.path.includes('/wp-json/'))
        ? `/wp-json/${resKey}`
        : `/api/${resKey}`;
      groupType = 'Service / Resource';
      groupDescription = `Endpoints servicing the '${resKey}' domain capability`;
    }

    if (!groupsMap.has(groupKey)) {
      groupsMap.set(groupKey, {
        id: `api_${groupKey.replace(/[^a-zA-Z0-9]/g, '_')}`,
        rawKey: groupKey,
        name: groupName,
        badge: groupBadge,
        type: groupType,
        description: groupDescription,
        endpoints: []
      });
    }

    groupsMap.get(groupKey).endpoints.push(ep);
  });

  // Calculate statistics for each API group (strictly filtering active services with endpoints > 0)
  const methodTotals = { GET: 0, POST: 0, PUT: 0, DELETE: 0, PATCH: 0, OTHER: 0 };

  const apis = Array.from(groupsMap.values())
    .filter((grp) => grp.endpoints.length > 0)
    .map((grp) => {
    const epCount = grp.endpoints.length;
    const methodCounts = { GET: 0, POST: 0, PUT: 0, DELETE: 0, PATCH: 0, OTHER: 0 };
    const tablesSet = new Set();
    let highCount = 0;
    let mediumCount = 0;
    let lowCount = 0;
    let lazyCount = 0;

    grp.endpoints.forEach((e) => {
      const m = e.method;
      if (methodCounts[m] !== undefined) {
        methodCounts[m]++;
      } else {
        methodCounts.OTHER++;
      }

      if (methodTotals[m] !== undefined) {
        methodTotals[m]++;
      } else {
        methodTotals.OTHER++;
      }

      if (e.level === 'HIGH') highCount++;
      else if (e.level === 'LOW') lowCount++;
      else mediumCount++;

      if (e.isLazyLoaded) lazyCount++;

      (e.connectedTables || []).forEach(tbl => {
        if (typeof tbl === 'string') tablesSet.add(tbl);
        else if (tbl && tbl.name) tablesSet.add(tbl.name);
      });
    });

    // Primary dominant method
    const primaryMethod = Object.entries(methodCounts)
      .sort((a, b) => b[1] - a[1])[0]?.[0] || 'GET';

    // Risk Level for the API
    const riskLevel = highCount > 0 ? 'HIGH' : (mediumCount > 0 ? 'MEDIUM' : 'LOW');

    return {
      ...grp,
      totalEndpoints: epCount,
      endpointsCount: epCount,
      methodCounts,
      primaryMethod,
      riskLevel,
      highEndpointsCount: highCount,
      mediumEndpointsCount: mediumCount,
      lowEndpointsCount: lowCount,
      lazyEndpointsCount: lazyCount,
      connectedTables: Array.from(tablesSet)
    };
  });

  // Sort APIs by total endpoints descending (largest APIs first)
  apis.sort((a, b) => b.totalEndpoints - a.totalEndpoints);

  const totalApisCount = apis.length;
  const totalEndpointsCount = normalizedEndpoints.length;
  const averageEndpointsPerApi = totalApisCount > 0
    ? Number((totalEndpointsCount / totalApisCount).toFixed(1))
    : 0;

  const maxEndpointsApi = apis[0] ? { name: apis[0].name, count: apis[0].totalEndpoints } : null;
  const minEndpointsApi = apis[apis.length - 1] ? { name: apis[apis.length - 1].name, count: apis[apis.length - 1].totalEndpoints } : null;

  return {
    apis,
    totalApisCount,
    totalEndpointsCount,
    averageEndpointsPerApi,
    groupBy: effectiveStrategy,
    methodTotals,
    maxEndpointsApi,
    minEndpointsApi
  };
}

// CommonJS compatibility for Node.js backend routes and scripts
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    getApiEndpointsBreakdown,
    formatResourceName
  };
}
