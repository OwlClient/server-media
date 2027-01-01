#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_MEDIA_BASE_URL, DIST_DIR } from './lib/constants.mjs';
import { CatalogBuildError, buildCatalog, resolveGeneratedAt } from './lib/catalog.mjs';
import { formatError, githubAnnotation } from './lib/errors.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const publish = args.includes('--publish');
const outIndex = args.indexOf('--out');
const outDir = path.resolve(ROOT, outIndex === -1 ? DIST_DIR : (args[outIndex + 1] ?? DIST_DIR));
const mediaBaseUrl = process.env.MEDIA_BASE_URL ?? DEFAULT_MEDIA_BASE_URL;

try {
  const generatedAt = await resolveGeneratedAt(ROOT);
  const { catalogPath, serverCount } = await buildCatalog({
    root: ROOT,
    outDir,
    publish,
    mediaBaseUrl,
    generatedAt,
  });
  console.log(`Built ${serverCount} server(s) (${publish ? 'publish' : 'local'} mode).`);
  console.log(`Catalog: ${path.relative(ROOT, catalogPath)}`);
} catch (error) {
  if (error instanceof CatalogBuildError) {
    if (process.env.GITHUB_ACTIONS === 'true') {
      for (const problem of error.errors) console.log(githubAnnotation(problem));
    }
    for (const problem of error.errors) console.error(formatError(problem));
    console.error(`\nBuild stopped: ${error.errors.length} validation problem(s). Run "npm run validate" for details.`);
  } else {
    console.error(error instanceof Error ? error.message : String(error));
  }
  process.exit(1);
}
