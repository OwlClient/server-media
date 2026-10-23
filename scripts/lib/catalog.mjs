import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import { API_VERSION, MEDIA_KINDS, MEDIA_SPECS, NON_PUBLISHED_IDS, SERVERS_DIR } from './constants.mjs';
import { loadRepository } from './repository.mjs';
import { encodeMedia } from './media.mjs';
import { validateCatalog } from './schema.mjs';

const execFileAsync = promisify(execFile);

/**
 * @typedef {import('./errors.mjs').ValidationError} ValidationError
 * @typedef {import('./repository.mjs').ServerRecord} ServerRecord
 */

export class CatalogBuildError extends Error {
  /** @param {ValidationError[]} errors */
  constructor(errors) {
    super(`catalog build failed with ${errors.length} problem(s)`);
    this.name = 'CatalogBuildError';
    this.errors = errors;
  }
}

/**
 * Timestamp for the catalog. It is never the wall clock: identical input must produce identical bytes.
 * SOURCE_DATE_EPOCH wins; otherwise the time of the HEAD commit is used.
 *
 * @param {string} root
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {Promise<string>}
 */
export async function resolveGeneratedAt(root, env = process.env) {
  const epoch = env.SOURCE_DATE_EPOCH ?? (await headCommitEpoch(root));
  if (!epoch || !/^\d+$/.test(epoch)) {
    throw new Error('Cannot pick a deterministic timestamp: set SOURCE_DATE_EPOCH or build from a git checkout.');
  }
  return new Date(Number(epoch) * 1000).toISOString();
}

/**
 * @param {string} root
 * @returns {Promise<string | undefined>}
 */
async function headCommitEpoch(root) {
  try {
    const { stdout } = await execFileAsync('git', ['log', '-1', '--format=%ct'], { cwd: root });
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Validates the repository and writes the public catalog under outDir:
 *
 *   outDir/v1/servers.json
 *   outDir/servers/<id>/<kind>.<sha256-16>.<ext>
 *
 * Media file names contain a content hash, so they can be cached forever. The catalog keeps a
 * stable name and a short cache lifetime, and its `version` field is the ETag.
 *
 * @param {object} options
 * @param {string} options.root Repository root.
 * @param {string} options.outDir Output directory. It is removed and rebuilt.
 * @param {boolean} options.publish When true, servers in NON_PUBLISHED_IDS are left out.
 * @param {string} options.mediaBaseUrl Absolute URL that media paths are resolved against.
 * @param {string} options.generatedAt RFC 3339 timestamp, see resolveGeneratedAt.
 */
export async function buildCatalog({ root, outDir, publish, mediaBaseUrl, generatedAt }) {
  const report = await loadRepository(root);
  if (report.errors.length > 0) throw new CatalogBuildError(report.errors);

  const included = report.servers.filter((server) => !publish || !NON_PUBLISHED_IDS.includes(server.id));
  const base = mediaBaseUrl.replace(/\/+$/, '');

  await rm(outDir, { recursive: true, force: true });
  await mkdir(path.join(outDir, API_VERSION), { recursive: true });
  // Created even when no server is published: the publish job syncs this directory, and a missing source fails the upload.
  await mkdir(path.join(outDir, SERVERS_DIR), { recursive: true });

  const servers = [];
  for (const server of included) {
    servers.push(await buildServerEntry(server, base, outDir));
  }

  /** @type {Record<string, string>} */
  const addresses = {};
  /** @type {{ domain: string, id: string }[]} */
  const wildcardDomains = [];
  for (const server of included) {
    for (const address of server.metadata.addresses) addresses[address] = server.id;
    for (const domain of server.metadata.wildcardDomains ?? []) wildcardDomains.push({ domain, id: server.id });
  }

  const body = {
    servers,
    addresses: sortObject(addresses),
    wildcardDomains: wildcardDomains.sort((a, b) => compare(a.domain, b.domain)),
  };
  const catalog = {
    apiVersion: API_VERSION,
    schemaVersion: 1,
    generatedAt,
    version: sha256(JSON.stringify(body)).slice(0, 16),
    mediaBaseUrl: base,
    ...body,
  };

  if (!validateCatalog(catalog)) {
    const errors = (validateCatalog.errors ?? []).map((/** @type {import('ajv').ErrorObject} */ problem) => ({
      file: `${SERVERS_DIR} (generated catalog)`,
      field: problem.instancePath,
      message: problem.message ?? 'is invalid',
    }));
    throw new CatalogBuildError(errors);
  }

  const catalogPath = path.join(outDir, API_VERSION, 'servers.json');
  await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
  return { catalog, catalogPath, serverCount: servers.length };
}

/**
 * @param {ServerRecord} server
 * @param {string} base
 * @param {string} outDir
 */
async function buildServerEntry(server, base, outDir) {
  const { metadata } = server;
  /** @type {Record<string, unknown>} */
  const entry = {
    id: metadata.id,
    name: metadata.name,
    description: metadata.description,
    addresses: metadata.addresses,
    primaryAddress: metadata.primaryAddress,
    minecraftVersions: metadata.minecraftVersions,
    gameTypes: metadata.gameTypes,
    primaryColor: metadata.primaryColor.toUpperCase(),
  };
  if (metadata.wildcardDomains?.length) entry.wildcardDomains = metadata.wildcardDomains;
  if (metadata.website) entry.website = metadata.website;
  if (metadata.socials) entry.socials = sortObject(metadata.socials);

  /** @type {Record<string, unknown>} */
  const media = {};
  for (const kind of MEDIA_KINDS) {
    const file = server.media[kind];
    if (!file) continue;
    const spec = MEDIA_SPECS[kind];
    const bytes = await encodeMedia(await readFile(file.path), spec);
    const sha = sha256(bytes);
    const ext = spec.output.format;
    const name = `${kind}.${sha.slice(0, 16)}.${ext}`;
    const dir = path.join(outDir, SERVERS_DIR, metadata.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, name), bytes);
    media[kind] = {
      url: `${base}/${SERVERS_DIR}/${metadata.id}/${name}`,
      sha256: sha,
      bytes: bytes.length,
      width: spec.output.width,
      height: spec.output.height,
      contentType: ext === 'png' ? 'image/png' : 'image/webp',
    };
  }
  entry.media = media;
  return entry;
}

/**
 * @param {Buffer | string} data
 */
function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * @param {string} a
 * @param {string} b
 */
function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * @param {Record<string, any>} object
 */
function sortObject(object) {
  return Object.fromEntries(Object.entries(object).sort(([a], [b]) => compare(a, b)));
}
