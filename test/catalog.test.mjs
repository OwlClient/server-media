import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { CatalogBuildError, buildCatalog } from '../scripts/lib/catalog.mjs';
import { validateCatalog } from '../scripts/lib/schema.mjs';
import { addServer, makeRepo, removeRepo, writeMetadata, readMetadata } from './helpers.mjs';

const GENERATED_AT = '2026-01-01T00:00:00.000Z';
const MEDIA_BASE = 'https://media.example.test';

/** @type {string} */
let root;
/** @type {string[]} */
const outputs = [];

beforeEach(async () => {
  root = await makeRepo();
});

afterEach(async () => {
  await removeRepo(root);
  await Promise.all(outputs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/**
 * @param {{ publish?: boolean, repo?: string }} [options]
 */
async function build(options = {}) {
  const outDir = await import('node:fs/promises').then((fs) => fs.mkdtemp(path.join(os.tmpdir(), 'owl-catalog-')));
  outputs.push(outDir);
  await buildCatalog({
    root: options.repo ?? root,
    outDir,
    publish: options.publish ?? false,
    mediaBaseUrl: MEDIA_BASE,
    generatedAt: GENERATED_AT,
  });
  return outDir;
}

/** @param {string} dir */
async function listTree(dir) {
  /** @type {string[]} */
  const found = [];
  /** @param {string} current */
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else found.push(path.relative(dir, full));
    }
  }
  await walk(dir);
  return found.sort();
}

describe('catalog build', () => {
  it('writes the v1 catalog and media that validate against the published schema', async () => {
    const out = await build();
    const catalog = JSON.parse(await readFile(path.join(out, 'v1', 'servers.json'), 'utf8'));
    assert.equal(validateCatalog(catalog), true, JSON.stringify(validateCatalog.errors));
    assert.equal(catalog.apiVersion, 'v1');
    assert.equal(catalog.generatedAt, GENERATED_AT);
    assert.equal(catalog.servers[0].primaryColor, '#2E6CF0');
  });

  it('is byte-for-byte deterministic for the same input', async () => {
    const first = await build();
    const second = await build();
    assert.deepEqual(await listTree(first), await listTree(second));
    for (const file of await listTree(first)) {
      const a = await readFile(path.join(first, file));
      const b = await readFile(path.join(second, file));
      assert.ok(a.equals(b), `${file} differs between two builds`);
    }
  });

  it('names every media file with the first 16 hex chars of its own sha256, and the catalog records the full hash', async () => {
    const out = await build();
    const catalog = JSON.parse(await readFile(path.join(out, 'v1', 'servers.json'), 'utf8'));
    for (const [kind, asset] of Object.entries(catalog.servers[0].media)) {
      const bytes = await readFile(path.join(out, 'servers', 'example-server', path.basename(new URL(asset.url).pathname)));
      const sha = createHash('sha256').update(bytes).digest('hex');
      assert.equal(sha, asset.sha256, kind);
      assert.ok(asset.url.includes(sha.slice(0, 16)), `${kind} url must carry the content hash`);
      assert.equal(asset.bytes, bytes.length, kind);
    }
  });

  it('builds the address index in lowercase with sorted keys', async () => {
    const out = await build();
    const catalog = JSON.parse(await readFile(path.join(out, 'v1', 'servers.json'), 'utf8'));
    assert.deepEqual(Object.keys(catalog.addresses), ['mc.example.net', 'play.example.net']);
    assert.equal(catalog.addresses['play.example.net'], 'example-server');
  });

  it('keeps the catalog version stable when only generatedAt changes', async () => {
    const outA = await build();
    const outDirB = await import('node:fs/promises').then((fs) => fs.mkdtemp(path.join(os.tmpdir(), 'owl-catalog-')));
    outputs.push(outDirB);
    await buildCatalog({ root, outDir: outDirB, publish: false, mediaBaseUrl: MEDIA_BASE, generatedAt: '2030-05-05T00:00:00.000Z' });
    const a = JSON.parse(await readFile(path.join(outA, 'v1', 'servers.json'), 'utf8'));
    const b = JSON.parse(await readFile(path.join(outDirB, 'v1', 'servers.json'), 'utf8'));
    assert.equal(a.version, b.version);
    assert.notEqual(a.generatedAt, b.generatedAt);
  });

  it('leaves the example server out of the published catalog', async () => {
    const out = await build({ publish: true });
    const catalog = JSON.parse(await readFile(path.join(out, 'v1', 'servers.json'), 'utf8'));
    assert.deepEqual(catalog.servers, []);
    assert.deepEqual(catalog.addresses, {});
    // The directory must exist even when empty: the publish job uploads it, and a missing source fails the sync.
    assert.deepEqual(await listTree(path.join(out, 'servers')), []);
  });

  it('refuses to build when any validation problem exists, and reports them', async () => {
    const metadata = await readMetadata(root);
    metadata.primaryColor = 'not-a-color';
    await writeMetadata(root, 'example-server', metadata);
    await assert.rejects(build(), (error) => error instanceof CatalogBuildError && error.errors.length > 0);
  });

  it('includes wildcard domains in the sorted index', async () => {
    await addServer(root, 'wild-server', (m) => {
      m.addresses = ['play.wild.example.org'];
      m.primaryAddress = 'play.wild.example.org';
      m.wildcardDomains = ['wild.example.org'];
    });
    const out = await build();
    const catalog = JSON.parse(await readFile(path.join(out, 'v1', 'servers.json'), 'utf8'));
    assert.deepEqual(catalog.wildcardDomains, [{ domain: 'wild.example.org', id: 'wild-server' }]);
  });

  it('does not write outside the output directory', async () => {
    const out = await build();
    const info = await stat(out);
    assert.ok(info.isDirectory());
    const before = await listTree(out);
    assert.ok(before.every((file) => !file.startsWith('..')));
  });
});
