// @ts-nocheck
/* eslint-disable */
/**
 * Localhost & Development Crawler Profile (HTTP & Local Node.js Environment)
 *
 * This profile is 100% physically isolated from the web/serverless production environment.
 * Any modifications to cloud/serverless timeouts or proxy relays will NOT affect this profile.
 *
 * Optimized for local developer workstations (Windows/macOS/Linux):
 * - DNS lookup concurrency: 50 powered by non-blocking UDP c-ares resolution.
 * - Subdomain candidate limit: 1500 (ensuring 200+ subdomains are fully harvested).
 * - Extended 90-second local analysis budget and up to 1200 chunks.
 */

const localCrawlerProfile = {
  name: 'local_development',
  isServerless: false,

  // Chunk crawling budget - deep enterprise traversal without artificial early cutoffs
  maxChunks: 1500,
  maxCrawlDurationMs: 60000,
  concurrency: 60,

  // Subdomain discovery & verification limits (high-throughput non-blocking UDP c-ares verification)
  dnsLookupConcurrency: 400,
  candidateTimeout: 550,
  subdomainValidationTimeout: 16000,
  subdomainCandidateLimit: 250000,
  activeDnsPrefixes: 950,

  // Passive reconnaissance timeouts (concurrent parallel execution — balanced for complete capture & speed)
  subdomainCenterTimeout: 18000,
  alienVaultTimeout: 10000,
  certSpotterPages: 25,
  certSpotterTimeout: 11000,
  crtShTimeout: 15000,
  hackerTargetTimeout: 3500,
  rapidDnsTimeout: 9000,
  chaosTimeout: 10000,
  urlScanTimeout: 8000,

  // Stage budget calculators
  canRunPhase2: (elapsed) => elapsed < 44000,
  canRunGatewayProbes: (elapsed) => elapsed < 51000,
  maxLegalWaitMs: (elapsed) => Math.max(6000, Math.min(12000, 56000 - elapsed)),
  maxSubdomainBudgetMs: (elapsed) => Math.max(9000, Math.min(20000, 52000 - elapsed))
};

module.exports = localCrawlerProfile;
