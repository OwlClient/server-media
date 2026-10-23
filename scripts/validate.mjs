#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { formatError, githubAnnotation } from './lib/errors.mjs';
import { loadRepository } from './lib/repository.mjs';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const rootArg = process.argv.indexOf('--root');
const root = rootArg === -1 ? DEFAULT_ROOT : path.resolve(process.argv[rootArg + 1] ?? '');

const { errors, servers } = await loadRepository(root);

if (process.env.GITHUB_ACTIONS === 'true') {
  for (const error of errors) console.log(githubAnnotation(error));
}

if (errors.length > 0) {
  for (const error of errors) console.error(formatError(error));
  console.error(`\nServer media validation failed with ${errors.length} problem(s).`);
  console.error('See docs/validation.md for what each rule checks.');
  process.exit(1);
}

console.log(`Server media validation passed: ${servers.length} server(s).`);
