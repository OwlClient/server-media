import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const EXAMPLE_DIR = path.join(ROOT, 'servers', 'example-server');

/**
 * Creates a throwaway repository containing only the valid example server. Every negative test
 * starts from this known-good state and breaks exactly one thing.
 *
 * @returns {Promise<string>} Absolute root of the temporary repository.
 */
export async function makeRepo() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'owl-server-media-'));
  await mkdir(path.join(root, 'servers'));
  await writeFile(path.join(root, 'retired-ids.json'), JSON.stringify({ schemaVersion: 1, retired: [] }));
  await cp(EXAMPLE_DIR, path.join(root, 'servers', 'example-server'), { recursive: true });
  return root;
}

/**
 * Copies the example server to another id, with metadata.id updated to match the new directory.
 *
 * @param {string} root
 * @param {string} id
 * @param {(metadata: any) => void} [mutate]
 */
export async function addServer(root, id, mutate) {
  const dir = path.join(root, 'servers', id);
  await cp(path.join(root, 'servers', 'example-server'), dir, { recursive: true });
  const metadata = await readMetadata(root, id);
  metadata.id = id;
  mutate?.(metadata);
  await writeMetadata(root, id, metadata);
  return dir;
}

/**
 * @param {string} root
 * @param {string} id
 */
export async function readMetadata(root, id = 'example-server') {
  return JSON.parse(await readFile(path.join(root, 'servers', id, 'metadata.json'), 'utf8'));
}

/**
 * @param {string} root
 * @param {string} id
 * @param {any} metadata
 */
export async function writeMetadata(root, id, metadata) {
  await writeFile(path.join(root, 'servers', id, 'metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
}

/**
 * @param {string} root
 */
export async function removeRepo(root) {
  await rm(root, { recursive: true, force: true });
}

/**
 * @param {import('../scripts/lib/errors.mjs').ValidationError[]} errors
 * @param {string} fragment
 */
export function hasError(errors, fragment) {
  return errors.some((error) => `${error.file} ${error.field ?? ''} ${error.message}`.includes(fragment));
}
