#!/usr/bin/env node
/**
 * Post-publish check. Compares what the public host serves with the catalog this build produced, and
 * fails the job on any mismatch, so a broken deploy shows up in Actions instead of in a player's client.
 *
 * Phases let the publish job check media before it replaces the catalog, so a broken upload never
 * becomes the live catalog:
 *   --phase media    check only the media URLs (run after the media upload)
 *   --phase catalog  check only the catalog URL (run after the catalog upload)
 *   --phase all      both (default)
 *
 * Usage: node scripts/verify-published.mjs [--phase media|catalog|all] [--catalog dist/v1/servers.json]
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { verifyPublished } from './lib/verify.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PHASES = ['media', 'catalog', 'all'];

const phaseArg = process.argv.indexOf('--phase');
const phase = phaseArg === -1 ? 'all' : process.argv[phaseArg + 1];
if (!PHASES.includes(phase)) {
  console.error(`Unknown phase "${phase}". Use media, catalog or all.`);
  process.exit(2);
}

const catalogArg = process.argv.indexOf('--catalog');
const catalogPath = path.resolve(ROOT, catalogArg === -1 ? 'dist/v1/servers.json' : process.argv[catalogArg + 1] ?? '');

const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
const { problems, checked } = await verifyPublished({ catalog, phase: /** @type {'media' | 'catalog' | 'all'} */ (phase) });

if (problems.length > 0) {
  for (const problem of problems) console.error(`::error title=Published media::${problem}`);
  console.error(`Verification failed (${phase}): ${problems.length} problem(s), ${checked} media asset(s) checked.`);
  process.exit(1);
}
console.log(`Verification passed (${phase}): ${checked} media asset(s) checked at ${catalog.mediaBaseUrl}.`);
