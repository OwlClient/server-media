import { createHash } from 'node:crypto';

export const USER_AGENT = 'owl-server-media-verify/1.0 (+https://owlclient.dev)';

/**
 * @typedef {'media' | 'catalog' | 'all'} VerifyPhase
 * @typedef {(url: string, init: RequestInit) => Promise<Response>} FetchLike
 * @typedef {{ server: string, kind: string, asset: { url: string, sha256: string, bytes: number } }} Job
 */

/**
 * Downloads what the public host serves and compares it with the catalog that was built. The fetch
 * function is injectable so that the rules can be tested without a network.
 *
 * @param {object} options
 * @param {any} options.catalog Parsed catalog produced by the build.
 * @param {VerifyPhase} options.phase
 * @param {FetchLike} [options.fetchImpl]
 * @param {number} [options.concurrency]
 * @returns {Promise<{ problems: string[], checked: number }>}
 */
export async function verifyPublished({ catalog, phase, fetchImpl = fetch, concurrency = 8 }) {
  /** @type {Job[]} */
  const jobs = phase === 'catalog'
    ? []
    : catalog.servers.flatMap((/** @type {any} */ server) =>
        Object.entries(server.media).map(([kind, asset]) => ({ server: server.id, kind, asset })),
      );

  /** @type {string[]} */
  const problems = [];
  for (let i = 0; i < jobs.length; i += concurrency) {
    const batch = jobs.slice(i, i + concurrency);
    const results = await Promise.all(batch.map((job) => checkAsset(job, fetchImpl)));
    for (const result of results) if (result) problems.push(result);
  }

  if (phase !== 'media') {
    const problem = await checkCatalog(catalog, fetchImpl);
    if (problem) problems.push(problem);
  }
  return { problems, checked: jobs.length };
}

/**
 * @param {Job} job
 * @param {FetchLike} fetchImpl
 */
async function checkAsset(job, fetchImpl) {
  const label = `${job.server}/${job.kind}`;
  try {
    const response = await fetchImpl(job.asset.url, { headers: { 'user-agent': USER_AGENT }, redirect: 'error' });
    if (!response.ok) return `${label}: HTTP ${response.status} for ${job.asset.url}`;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length !== job.asset.bytes) return `${label}: ${bytes.length} bytes, catalog says ${job.asset.bytes}`;
    const sha = createHash('sha256').update(bytes).digest('hex');
    if (sha !== job.asset.sha256) return `${label}: sha256 mismatch for ${job.asset.url}`;
    return null;
  } catch (error) {
    return `${label}: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/**
 * The catalog must be reachable at its public path, and must be the document this build produced.
 *
 * @param {any} catalog
 * @param {FetchLike} fetchImpl
 */
async function checkCatalog(catalog, fetchImpl) {
  const url = `${catalog.mediaBaseUrl}/v1/servers.json`;
  try {
    const response = await fetchImpl(url, { headers: { 'user-agent': USER_AGENT }, redirect: 'error' });
    if (!response.ok) return `catalog: HTTP ${response.status} at ${url}`;
    const live = JSON.parse(await response.text());
    if (live.version !== catalog.version) return `catalog: public version ${live.version} differs from build ${catalog.version}`;
    return null;
  } catch (error) {
    return `catalog: ${error instanceof Error ? error.message : String(error)} at ${url}`;
  }
}
