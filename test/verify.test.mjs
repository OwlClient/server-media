import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { verifyPublished } from '../scripts/lib/verify.mjs';

const BYTES = Buffer.from('owl-media-bytes');
const SHA = (await import('node:crypto')).createHash('sha256').update(BYTES).digest('hex');
const BASE = 'https://media.example.test';
const ASSET_URL = `${BASE}/servers/example-server/icon.${SHA.slice(0, 16)}.png`;

const catalog = {
  mediaBaseUrl: BASE,
  version: 'abcdef0123456789',
  servers: [
    {
      id: 'example-server',
      media: { icon: { url: ASSET_URL, sha256: SHA, bytes: BYTES.length } },
    },
  ],
};

/**
 * Fake network: a map from URL to response parts. Anything not in the map is a 404.
 *
 * @param {Record<string, { status?: number, body?: Buffer | string }>} routes
 */
function fakeFetch(routes) {
  return async (/** @type {string} */ url) => {
    const route = routes[url];
    if (!route) return new Response('not found', { status: 404 });
    const body = route.body === undefined || typeof route.body === 'string' ? route.body : new Uint8Array(route.body);
    return new Response(body ?? '', { status: route.status ?? 200 });
  };
}

const catalogBody = JSON.stringify({ version: catalog.version });

describe('verifyPublished', () => {
  it('passes when every asset and the catalog match the build', async () => {
    const fetchImpl = fakeFetch({
      [ASSET_URL]: { body: BYTES },
      [`${BASE}/v1/servers.json`]: { body: catalogBody },
    });
    const { problems, checked } = await verifyPublished({ catalog, phase: 'all', fetchImpl });
    assert.deepEqual(problems, []);
    assert.equal(checked, 1);
  });

  it('fails when the served bytes differ from the catalog hash', async () => {
    const fetchImpl = fakeFetch({ [ASSET_URL]: { body: Buffer.from('tampered-bytes') } });
    const { problems } = await verifyPublished({ catalog, phase: 'media', fetchImpl });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /bytes, catalog says/);
  });

  it('fails on a missing asset (404) and names the URL', async () => {
    const { problems } = await verifyPublished({ catalog, phase: 'media', fetchImpl: fakeFetch({}) });
    assert.match(problems[0], /HTTP 404/);
    assert.ok(problems[0].includes(ASSET_URL));
  });

  it('fails when the bytes have the right length but the wrong hash', async () => {
    const sameLength = Buffer.alloc(BYTES.length, 0x41);
    const fetchImpl = fakeFetch({ [ASSET_URL]: { body: sameLength } });
    const { problems } = await verifyPublished({ catalog, phase: 'media', fetchImpl });
    assert.match(problems[0], /sha256 mismatch/);
  });

  it('treats a network error as a problem instead of crashing', async () => {
    const fetchImpl = async () => {
      throw new TypeError('fetch failed');
    };
    const { problems } = await verifyPublished({ catalog, phase: 'media', fetchImpl });
    assert.match(problems[0], /fetch failed/);
  });

  it('fails when the public catalog is a different build', async () => {
    const fetchImpl = fakeFetch({
      [ASSET_URL]: { body: BYTES },
      [`${BASE}/v1/servers.json`]: { body: JSON.stringify({ version: 'ffffffffffffffff' }) },
    });
    const { problems } = await verifyPublished({ catalog, phase: 'all', fetchImpl });
    assert.ok(problems.some((p) => p.includes('differs from build')), problems.join('; '));
  });

  it('checks only media in the media phase, so the catalog can stay untouched until media is good', async () => {
    const fetchImpl = fakeFetch({ [ASSET_URL]: { body: BYTES } });
    const { problems } = await verifyPublished({ catalog, phase: 'media', fetchImpl });
    assert.deepEqual(problems, []);
  });

  it('checks only the catalog in the catalog phase', async () => {
    const fetchImpl = fakeFetch({ [`${BASE}/v1/servers.json`]: { body: catalogBody } });
    const { problems, checked } = await verifyPublished({ catalog, phase: 'catalog', fetchImpl });
    assert.deepEqual(problems, []);
    assert.equal(checked, 0);
  });
});
