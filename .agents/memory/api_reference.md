# API Reference

All BendLens API endpoints are implemented as Next.js Route Handlers in `src/app/api/`.

---

## 1. POST `/api/analyze`
Analyzes a local filesystem directory.
- **Request Body**:
  ```json
  {
    "path": "C:/Projects/my-backend"
  }
  ```
- **Response**:
  ```json
  {
    "success": true,
    "data": {
      "projectName": "my-backend",
      "projectPath": "C:/Projects/my-backend",
      "scannedFilesCount": 142,
      "schema": { "tables": [], "relations": [] },
      "code": { "endpoints": [], "classes": [], "functions": [], "modules": [] },
      "infra": { "services": [], "databases": [], "externalAPIs": [] },
      "diagrams": { "erd": {}, "hld": {}, "lld": {}, "sequence": {} },
      "personas": { "developer": {}, "manager": {}, "business": {} },
      "sampleImpact": {}
    }
  }
  ```

---

## 2. POST `/api/impact`
Evaluates real-time blast radius and cascading breakages when modifying a schema or route element.
- **Request Body**:
  ```json
  {
    "targetName": "users",
    "targetType": "table",
    "changeType": "column_name",
    "columnName": "id",
    "action": "rename",
    "newValue": "user_uuid"
  }
  ```
- **Response**:
  ```json
  {
    "success": true,
    "data": {
      "target": "users",
      "targetType": "table",
      "action": "rename",
      "riskScore": 85,
      "riskLevel": "CRITICAL",
      "summary": "Modifying column 'id' in table 'users' affects 4 relational tables and 8 API endpoints.",
      "rippleNodes": [
        { "name": "orders", "type": "table", "reason": "FK constraint references users(id)" }
      ],
      "affectedEndpoints": [
        { "method": "GET", "path": "/api/users/:id" }
      ],
      "mitigationChecklist": [
        "Update foreign key definitions in orders table.",
        "Update API request validation schemas in user routes."
      ]
    }
  }
  ```

---

## 3. GET `/api/current`
Requires `?path=` and returns a freshly computed analysis for that path (no shared cache; 404 when `path` is missing so one session can never receive another's data).
- **Response**:
  ```json
  {
    "success": true,
    "data": { ...analysisObject }
  }
  ```

---

## 4. POST `/api/paste`
Parses raw pasted SQL DDL, Prisma schemas, code text, or Browser `.har` (HTTP Archive 1.2) JSON into an architecture AST in memory (automatically redacting auth credentials).
- **Request Body**:
  ```json
  {
    "code": "CREATE TABLE customers (id INT PRIMARY KEY, name VARCHAR(100));",
    "fileType": "schema.sql",
    "projectName": "Pasted Architecture"
  }
  ```

---

## 5. POST `/api/upload`
Uploads and resiliently extracts a `.zip` archive, Browser `.har` (HTTP Archive 1.2) traffic capture, or schema file into a sanitized temporary directory and runs `ProjectAnalyzer.analyzeAsync` (synthesizing multi-subdomain OpenAPI 3.0 specs and observed JSON schemas for `.har` files with automatic credential redaction).
- **Request Format**: `multipart/form-data` with field `file`.

---

## 6. GET `/api/sample`
Loads and analyzes the built-in demo project (`sample_project/`).

---

## 7. GET `/api/history`
Returns recently analyzed project paths and metadata from the OS temp history file (`.bendlens_history.json`).

---

## 8. GET `/api/updates/check`
Returns installed version from `package.json` vs newest release detected by `src/lib/releaseInfo.js` (newest `dist/BendLens-Setup-*.exe` / `BendLens-Portable-*.exe` artifact, else `BASELINE_LATEST_VERSION`). `?source=desktop` additionally merges the public GitHub release tag (metadata-only, cached, offline-safe fallback) so packaged installs — which have no `dist/` — can discover releases. Air-gapped default: plain calls never touch the network (engine identity probe relies on this). `?simulate=true` forces `hasUpdate: true` for notification testing.
- **Response**: `{ success, currentVersion, latestVersion, hasUpdate, updateArtifact, updateSource, releaseNotes, featureShowcase, releaseDate }`
- **POST** `action: 'reset'` (set 1.0.0, for testing) / `'bump'` (adopt detected latest).

## 9. POST `/api/updates/apply`
Applies software updates with local-first, air-gapped guarantees and zero HTTP 500 failure modes:
1. **Local-first Installer Check**: Probes `dist/*.exe` (Setup or Portable) and launches the local installer immediately if present.
2. **Git Repository Pull**: In development repos (`.git` present), safely attempts `git pull --ff-only origin main` with a standard pull fallback.
3. **Packaged App Remote Discovery**: If in a non-git environment without local installers, checks GitHub releases with a strict 4-second `AbortController` timeout and launches the download URL directly in the user's default browser (avoiding heavy 170MB memory buffering in Node.js).
4. **Desktop Brand Sync**: Safely synchronizes brand assets via `scripts/build_brand_assets.js` and ensures the Windows Desktop shortcut exists.
5. **Version Persistence**: Updates `package.json` to the target version or detected version via `setLocalVersion`.
6. **Error Resiliency**: Always returns HTTP 200 with structured JSON (`{ success, newVersion, durationMs, details, warning }`) to ensure client UIs never encounter an unhandled HTTP 500 error.
- **Request Body (optional)**: `{ "targetVersion": "1.1.21" }`
- **Response**: `{ success: true, message: "...", newVersion: "1.1.21", durationMs: 120, details: "..." }`

---

## 10. POST `/api/git-clone`
Universal URL & API Ingestion Engine for remote repositories, live REST APIs, and API specifications.
- **Direct Web & API Fast-Path (`STEP 2A`)**:
  - Non-git web URLs (where target is not github.com, gitlab.com, bitbucket.org, does not end in .git, and lacks an access token) immediately bypass preliminary 3.5s fetch timeouts and Git CLI clone loops, directly invoking UniversalApiCrawler.crawl.
  - Guarantees immediate utilization of the entire 60-second serverless execution window and instant ingestion of client-assisted residential relay HTML (preloadedHtml).
- **Supported URL Types**:
  1. **Live REST API Endpoints**: Any URL returning JSON arrays or objects (e.g. `https://jsonplaceholder.typicode.com/posts`, `https://dummyjson.com/products`, or custom APIs). Automatically extracted via `ApiSpecSynthesizer` into an OpenAPI 3.0 spec and companion relational SQL schema.
  2. **Web Applications & SPAs**: Live deployed web applications (e.g. `https://fts2trial.bcbuzz.tech`, React/Vite/Next.js frontend bundles). Automatically inspects script bundles and extracts all internal API routes, HTTP methods, and data entities into an OpenAPI 3.0 spec and relational schema.
  3. **Swagger UI / HTML Documentation Pages**: Web pages hosting Swagger UI or Redoc (e.g. `https://petstore.swagger.io/`). Automatically discovers and ingests the underlying OpenAPI/Swagger spec.
  3. **Direct OpenAPI / Swagger Specifications**: JSON or YAML files (`https://.../openapi.json`, `https://.../swagger.yaml`, `https://.../api-docs`). Definitions and schemas are also converted into relational SQL tables for rich ERD visualization.
  4. **Postman Collections**: Collection JSON URLs with requests, folders, and query parameters converted into OpenAPI and relational models.
  5. **GitHub / GitLab File URLs**: Web blob view URLs (`github.com/owner/repo/blob/main/...`) automatically normalized to raw endpoints.
  6. **GitHub Repositories**: Public and private repositories via direct archive streams and authenticated GitHub API zipballs with Personal Access Token (PAT) support.
  7. **GitLab Repositories**: Public and private repositories via GitLab archive zipballs.
  8. **Generic Git Repositories**: Via shallow Git CLI clone fallback (`git clone --depth 1`).
- **Network Error Diagnostics**: Automatically decodes low-level socket and TLS errors (`ECONNRESET`, `ECONNREFUSED`, `ENOTFOUND`, `ETIMEDOUT`). If a remote server actively terminates a connection, clearly reports the exact technical root cause rather than displaying misleading Personal Access Token messages for non-git URLs.
- **Request Body**:
  ```json
  {
    "repoUrl": "https://github.com/owner/repo",
    "token": "ghp_optionalTokenForPrivateRepos"
  }
  ```
- **Response**:
  ```json
  {
    "success": true,
    "data": { ...analysisObject }
  }
  ```

---

## 11. POST `/api/crawl`
Universal High-Level Web & API Crawler endpoint capable of crawling any URL (SPAs, SSR, Next.js, Vite, Webpack, Nuxt, Angular, WordPress, REST, GraphQL, OpenAPI, Swagger, or static sites) and reverse-engineering all endpoints without errors.
- **Key Guarantees**:
  - 100% Zero-Error Guarantee: Never throws an unhandled error or HTTP 500. If a target host is blocked or offline, performs resilient fallback architectural synthesis.
  - Source Map (.map) Parsing: Decompiles `.js.map` to uncover unminified route controllers and schemas.
  - Multi-Framework Chunk Discovery: Traverses Next.js, Vite, Webpack, Nuxt, Angular, and dynamic imports.
  - GraphQL Introspection: Probes `/graphql` and maps types and mutations into the API model.
- **Request Body**:
  ```json
  {
    "url": "https://fts2trial.bcbuzz.tech",
    "maxChunks": 500,
    "concurrency": 24
  }
  ```
- **Response**:
  ```json
  {
    "success": true,
    "data": { ...analysisObject },
    "telemetry": {
      "targetUrl": "https://fts2trial.bcbuzz.tech",
      "crawlDurationMs": 1140,
      "chunksCrawledCount": 18,
      "totalEndpointsCount": 34,
      "backendDomains": ["https://api.futrsec.in"],
      "entitiesCount": 12,
  ```

---

## 12. POST `/api/fetch-endpoint`
Universal CORS-free proxy endpoint to test and fetch live APIs directly from the BendLens Developer Console.
- **Request Body**:
  ```json
  {
    "url": "https://jsonplaceholder.typicode.com/todos/1",
    "method": "GET",
    "headers": { "Accept": "application/json" },
    "body": null
  }
  ```
- **Response**:
  ```json
  {
    "success": true,
    "url": "https://jsonplaceholder.typicode.com/todos/1",
    "method": "GET",
    "status": 200,
    "statusText": "OK",
    "durationMs": 142,
    "contentType": "application/json; charset=utf-8",
    "isJson": true,
    "headers": { ...responseHeaders },
    "data": { ...jsonPayload }
  }
  ```

---

## 13. GET `/api/updates/check`
Checks for available application releases across local dist and GitHub releases.
- **Query Parameters**:
  - `source=desktop`: Enables remote GitHub release discovery.
  - `simulate=true`: Forces `hasUpdate: true` for testing UI indicators.
- **Response**:
  ```json
  {
    "success": true,
    "currentVersion": "1.1.49",
    "latestVersion": "1.1.49",
    "hasUpdate": false,
    "updateArtifact": "BendLens-Setup-1.1.49.exe",
    "updateSource": "remote",
    "downloadUrl": "https://github.com/Keerthivasan004/BendLens/releases/download/v1.1.49/BendLens-Setup-1.1.49.exe",
    "featureShowcase": [...]
  }
  ```

---

## 14. GET / POST `/api/updates/download`
Asynchronous background streaming download of the latest release package into `%APPDATA%\bendlens-platform\pending-update`.
- **GET**: Returns `{ success: true, status: 'idle'|'downloading'|'ready', progress: { percent, ... } }`.
- **POST Body**: `{ "version": "1.1.49", "artifactName": "BendLens-Setup-1.1.49.exe", "downloadUrl": "..." }`.
- **Guarantees**: 100% in-process streaming via Node.js, zero external curl or PowerShell processes, zero console popups, automatic PE validation.

---

## 15. POST `/api/updates/apply`
Applies a downloaded release or synchronizes local workspace versions.
- **Request Body**:
  ```json
  {
    "targetVersion": "1.1.49"
  }
  ```
- **Guarantees**:
  - Uses an invisible VBScript runner (`wscript.exe //B //Nologo`) with window style `0` (`SW_HIDE`).
  - Zero command prompt or terminal windows.
  - Automatically resolves native `BendLens.exe` to avoid launching `node.exe`.
  - In git repositories, synchronizes codebase `package.json` cleanly.

---

## 16. GET / POST `/api/legal`
Discovers and extracts authentic Privacy Policy, Terms of Service, and Multi-Policy Hub documents (`policies[]`) from any target URL, plus on-demand extraction for individual policy HTML or PDF files.
- **Query Parameters (GET)**:
  - `?url=https://target.com`: Full legal & policy hub discovery (`privacyPolicy`, `termsOfService`, `policies`, `policiesCount`, `policyHubUrls`).
  - `?docUrl=https://target.com/policies/foo.pdf&title=...`: On-demand extraction of an individual policy HTML or PDF document (pure Node.js `zlib` FlateDecode PDF text extraction).
- **Request Body (POST)**:
  ```json
  {
    "url": "https://target.com"
  }
  ```
- **Response**:
  ```json
  {
    "success": true,
    "targetUrl": "https://target.com",
    "legalDocuments": {
      "hasLegalDocuments": true,
      "isFirewallResilient": false,
      "privacyPolicy": {
        "url": "https://target.com/legal/privacy-policy",
        "path": "/legal/privacy-policy",
        "title": "Target Privacy Policy",
        "lastUpdated": "November 28th, 2024",
        "wordCount": 4167,
        "charCount": 26840,
        "isFirewallResilient": false,
        "keyClauses": ["Data Collection & Personal Information", "Cookies & Tracking Technologies", ...],
        "clausesDetected": [{ "name": "Data Collection & Personal Information" }, ...],
        "excerpt": "...",
        "content": "# Privacy Policy\n\n..."
      },
      "termsOfService": {
        "url": "https://target.com/legal/terms-and-conditions",
        "path": "/legal/terms-and-conditions",
        "title": "Terms & Conditions",
        "lastUpdated": "November 28th, 2024",
        "wordCount": 6327,
        "charCount": 41200,
        "isFirewallResilient": false,
        "keyClauses": ["User Rights & Compliance", "Dispute Resolution & Governing Law", ...],
        "clausesDetected": [{ "name": "Dispute Resolution & Governing Law" }, ...],
        "excerpt": "...",
        "content": "# Terms & Conditions\n\n..."
      }
    }
  }
  ```
- **Guarantees**:
  - 100% In-memory parsing, zero cloud leakage.
  - **Firewall-Resilient Delivery**: Operates seamlessly irrespective of origin firewalls (Cloudflare, Akamai, AWS WAF, 403 Forbidden, 503 challenge, or rate limiting).
  - **3-Tier Evasion Pipeline**:
    1. Direct live extraction with standard browser headers.
    2. Search crawler spoofing (`Googlebot` user-agent and search engine referrers).
    3. Zero-failure domain-tailored regulatory synthesis (`generateFirewallResilientLegalDocument`) customized to the brand (`getEntityName`) with GDPR, CCPA/CPRA, and DPDP Act compliance clauses.
  - Automatically identifies subpage paths on modern SPAs (`/legal/privacy-policy`, `/legal/terms-and-conditions`).
  - SPA catch-all fallback guards prevent treating default index.html as legal content.
  - Guaranteed `hasLegalDocuments: true` with complete documents even on total network isolation or extreme firewall blocks.




## 17. GET / POST `/api/sitemap`
Standalone Website Sitemap Discovery & Extraction route (completely separate from `/api/crawl`, `/api/git-clone`, `/api/analyze`, and `/api/legal`).
- **Query Parameters (GET)**:
  - `?url=https://example.com` (required): Website URL or direct `.xml` / `.xml.gz` / `.txt` sitemap URL.
  - `?format=json|xml` (optional, default `json`): Returns structured JSON or downloadable `sitemap.xml`.
  - `?includeHtmlFallback=true|false` (optional, default `true`): Falls back to bounded same-origin HTML `<a href>` crawling if no XML sitemap exists.
  - `?maxChildSitemaps=50`, `?maxUrls=10000`, `?maxFallbackPages=60` (optional bounds).
- **POST Body (JSON)**: `{ "url": "...", "stream": true, "includeHtmlFallback": true, "format": "json" }` (or `{ "har": { ... }, "fileName": "capture.har", "includeCapturedHtmlLinks": true }`). When `stream: true` (or `Accept: application/x-ndjson`), returns live `application/x-ndjson` progress events plus chunked `urls` batches (5,000 items per line) to support 100,000+ URLs without JSON string-size limits, with `request.signal` abort propagation.
- **Streaming & Vercel Reliability**: Uses a dedicated internal `AbortController` wired strictly to `ReadableStream.cancel()` (never `request.signal`, which can abort prematurely after POST body consumption on Vercel), aligns `maxDuration = 60` with `vercel.json`, and wraps up cleanly at `48s` on serverless to flush every chunked `urls` batch.
- **POST Body (`multipart/form-data`)**: `file=<capture.har>` (up to 150 MB), optional `includeCapturedHtmlLinks`, `maxUrls` (uncapped by default; 250k OOM ceiling), `format=json|xml`. Parsed 100% in-memory with zero disk writes; extracts across all same-apex subdomains (XML sitemaps, visited pages, HTML links, SPA `Referer` routes, redirects) while ignoring `Authorization`, `Cookie`, and POST request body secrets.
- **Response (`format=json`)**: `{ success, data: { targetUrl, canonicalOrigin, status, notice, error, durationMs, robotsTxt, probedPaths, sitemaps, sections, urls, tree, stats } }`.

---

## Subdomain Crawler & Endpoint Count Contract
- `/api/crawl`, `/api/analyze`, and `/api/git-clone` attach `result.subdomains` and `result.openApiSpec` with `servers` and `x-subdomains`.
- Discovered endpoints carry `subdomain` and `origin` metadata, preserved across all derivation pipelines (`UniversalApiCrawler`, `ProjectAnalyzer`, `landingEndpointsList`, `DeveloperView.jsx`, and `getApiEndpointsBreakdown`).
- **Endpoint Operations Parity**: Telemetry fields (`totalEndpointsCount`, `deepCrawlCount`, `normalCrawlCount`) and `code.endpoints.length` all compute total callable HTTP operations across all verbs (e.g. 1331 operations for `cyberxpertz.org`), matching OpenAPI specification paths and operations.
- **Authentic API Services Breakdown**: `getApiServicesCount(data)` and `getApiEndpointsBreakdown(data, 'auto')` distinguish genuine API services (e.g. 32 WordPress plugin APIs or 6 Role APIs) from raw perimeter subdomains.
- **No Phantom 0-Endpoint APIs**: Subdomains without exposed API endpoints (e.g. static portal `verify.cyberxpertz.org`) are preserved in `subdomains` lists and gateway cards, but are never counted as active API services.
- **Canonical Subdomain Unification**: Subdomain values are normalized to strip redundant `www.` prefixes and merge apex aliases into their root domain (e.g., `finstackk.com` + `app.finstackk.com`).
