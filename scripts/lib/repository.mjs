import { readFile, readdir, lstat, stat } from 'node:fs/promises';
import path from 'node:path';

import {
  ALLOWED_MEDIA_FILE,
  EXTENSION_FORMATS,
  MAX_METADATA_BYTES,
  MEDIA_SPECS,
  METADATA_FILE,
  RETIRED_IDS_FILE,
  SERVERS_DIR,
} from './constants.mjs';
import { explainHostname, matchesWildcard } from './hosts.mjs';
import { inspectMedia, sniffFormat } from './media.mjs';
import { SERVER_ID_PATTERN, validateMetadata, validateRetiredIds } from './schema.mjs';

/**
 * @typedef {import('./errors.mjs').ValidationError} ValidationError
 * @typedef {{ file: string, path: string, format: 'png' | 'jpeg' | 'webp', width: number, height: number }} MediaFile
 * @typedef {{ id: string, relDir: string, metadata: Metadata, media: Record<string, MediaFile> }} ServerRecord
 * @typedef {{ id: string, name: string, description: string, addresses: string[], primaryAddress: string, wildcardDomains?: string[], minecraftVersions: string[], gameTypes: string[], primaryColor: string, website?: string, socials?: Record<string, string> }} Metadata
 *   The shape that schemas/metadata.schema.json guarantees once validateMetadata has passed.
 * @typedef {{ errors: ValidationError[], servers: ServerRecord[], retiredIds: Set<string> }} RepositoryReport
 */

/**
 * Reads and checks the whole content tree. Nothing is written. Every problem is collected so that a
 * contributor sees all of them in one CI run instead of fixing them one at a time.
 *
 * @param {string} root Absolute path of the repository.
 * @returns {Promise<RepositoryReport>}
 */
export async function loadRepository(root) {
  /** @type {ValidationError[]} */
  const errors = [];
  const retiredIds = await readRetiredIds(root, errors);

  /** @type {ServerRecord[]} */
  const servers = [];
  for (const dirName of await readServerDirectories(root, errors)) {
    const record = await loadServer(root, dirName, retiredIds, errors);
    if (record) servers.push(record);
  }

  checkAcrossServers(servers, errors);
  servers.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { errors, servers, retiredIds };
}

/**
 * @param {string} root
 * @param {ValidationError[]} errors
 * @returns {Promise<Set<string>>}
 */
async function readRetiredIds(root, errors) {
  const file = RETIRED_IDS_FILE;
  const data = await readJson(path.join(root, file), file, errors);
  if (data === undefined) return new Set();
  if (!validateRetiredIds(data)) {
    for (const problem of validateRetiredIds.errors ?? []) {
      errors.push({ file, field: fieldOf(problem.instancePath), message: problem.message ?? 'is invalid' });
    }
    return new Set();
  }
  return new Set(data.retired.map((/** @type {{ id: string }} */ entry) => entry.id));
}

/**
 * Returns the names of directories under servers/. Anything else at that level fails, including
 * symlinks, files and names that cannot be a server id (which also rules out path traversal).
 *
 * @param {string} root
 * @param {ValidationError[]} errors
 * @returns {Promise<string[]>}
 */
async function readServerDirectories(root, errors) {
  const serversDir = path.join(root, SERVERS_DIR);
  let info;
  try {
    info = await lstat(serversDir);
  } catch {
    errors.push({ file: SERVERS_DIR, message: 'directory is missing' });
    return [];
  }
  if (info.isSymbolicLink() || !info.isDirectory()) {
    errors.push({ file: SERVERS_DIR, message: 'must be a real directory, not a symbolic link or file' });
    return [];
  }

  const names = [];
  const entries = await readdir(serversDir, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const rel = `${SERVERS_DIR}/${entry.name}`;
    if (entry.isSymbolicLink()) {
      errors.push({ file: rel, message: 'symbolic links are not allowed' });
    } else if (!entry.isDirectory()) {
      errors.push({ file: rel, message: 'only server directories are allowed directly under servers/' });
    } else if (!isValidDirectoryId(entry.name)) {
      errors.push({
        file: rel,
        message: 'directory name must be a server id: 2 to 32 lowercase letters, digits or single hyphens',
      });
    } else {
      names.push(entry.name);
    }
  }
  return names;
}

/**
 * @param {string} name
 */
function isValidDirectoryId(name) {
  return name.length >= 2 && name.length <= 32 && SERVER_ID_PATTERN.test(name);
}

/**
 * @param {string} root
 * @param {string} dirName
 * @param {Set<string>} retiredIds
 * @param {ValidationError[]} errors
 * @returns {Promise<ServerRecord | null>}
 */
async function loadServer(root, dirName, retiredIds, errors) {
  const relDir = `${SERVERS_DIR}/${dirName}`;
  const absDir = path.join(root, relDir);
  const metadataRel = `${relDir}/${METADATA_FILE}`;

  const entries = await readdir(absDir, { withFileTypes: true });
  const fileNames = [];
  for (const entry of entries) {
    const rel = `${relDir}/${entry.name}`;
    if (entry.isSymbolicLink()) {
      errors.push({ file: rel, message: 'symbolic links are not allowed' });
    } else if (entry.isDirectory()) {
      errors.push({ file: rel, message: 'subdirectories are not allowed inside a server directory' });
    } else if (!entry.isFile()) {
      errors.push({ file: rel, message: 'only regular files are allowed' });
    } else if (entry.name !== METADATA_FILE && !ALLOWED_MEDIA_FILE.test(entry.name)) {
      errors.push({
        file: rel,
        message: `file is not part of the server media contract; allowed names are ${METADATA_FILE}, icon.png, logo.png, background.(png|jpg|webp), banner.(png|jpg|webp)`,
      });
    } else {
      fileNames.push(entry.name);
    }
  }
  if (!fileNames.includes(METADATA_FILE)) {
    errors.push({ file: metadataRel, message: 'is missing; every server needs a metadata.json' });
    return null;
  }

  const metadata = await readMetadata(path.join(absDir, METADATA_FILE), metadataRel, errors);
  if (!metadata) return null;

  if (metadata.id !== dirName) {
    errors.push({ file: metadataRel, field: 'id', message: `must equal the directory name "${dirName}"` });
  }
  if (retiredIds.has(metadata.id)) {
    errors.push({ file: metadataRel, field: 'id', message: `"${metadata.id}" was retired and cannot be reused; see ${RETIRED_IDS_FILE}` });
  }
  if (!metadata.addresses.includes(metadata.primaryAddress)) {
    errors.push({ file: metadataRel, field: 'primaryAddress', message: 'must be one of the values listed in addresses' });
  }
  for (const host of [...metadata.addresses, ...(metadata.wildcardDomains ?? [])]) {
    const problem = explainHostname(host);
    if (problem) errors.push({ file: metadataRel, field: 'addresses', message: `"${host}" ${problem}` });
  }

  const media = await checkMedia(absDir, relDir, fileNames, errors);
  return { id: metadata.id, relDir, metadata, media };
}

/**
 * @param {string} absPath
 * @param {string} rel
 * @param {ValidationError[]} errors
 * @returns {Promise<Metadata | null>} The parsed metadata, or null when it is not valid.
 */
async function readMetadata(absPath, rel, errors) {
  const info = await stat(absPath);
  if (info.size > MAX_METADATA_BYTES) {
    errors.push({ file: rel, message: `is ${info.size} bytes; the limit is ${MAX_METADATA_BYTES}` });
    return null;
  }
  const text = await readFile(absPath, 'utf8');
  if (text.charCodeAt(0) === 0xfeff) {
    errors.push({ file: rel, message: 'must not start with a byte order mark' });
    return null;
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    errors.push({ file: rel, message: `is not valid JSON: ${error instanceof Error ? error.message : String(error)}` });
    return null;
  }
  if (!validateMetadata(data)) {
    const seen = new Set();
    for (const problem of validateMetadata.errors ?? []) {
      const described = describeSchemaError(problem, data);
      const key = `${described.field}|${described.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      errors.push({ file: rel, ...described });
    }
    return null;
  }
  // validateMetadata has accepted the value, so it has the Metadata shape.
  return /** @type {Metadata} */ (data);
}

/**
 * Turns an ajv error into a sentence a contributor can act on.
 *
 * @param {import('ajv').ErrorObject} problem
 * @param {any} data
 * @returns {{ field: string, message: string }}
 */
function describeSchemaError(problem, data) {
  const base = fieldOf(problem.instancePath);
  const hostnameField = /^(addresses|primaryAddress|wildcardDomains)/.test(base);
  if (hostnameField && ['pattern', 'format', 'minLength', 'maxLength'].includes(problem.keyword)) {
    const value = valueAt(data, problem.instancePath);
    return { field: base, message: `"${String(value)}" ${explainHostname(value) ?? 'is not a valid hostname'}` };
  }
  switch (problem.keyword) {
    case 'additionalProperties': {
      const extra = String(problem.params.additionalProperty);
      return { field: joinField(base, extra), message: 'is an unknown field; remove it (see docs/metadata.md)' };
    }
    case 'required':
      return { field: joinField(base, String(problem.params.missingProperty)), message: 'is required' };
    case 'enum':
      return {
        field: base,
        message: `must be one of ${problem.params.allowedValues.map((/** @type {unknown} */ v) => JSON.stringify(v)).join(', ')}`,
      };
    case 'const':
      return { field: base, message: `must be ${JSON.stringify(problem.params.allowedValue)}` };
    case 'type':
      return { field: base, message: `must be a ${problem.params.type}` };
    case 'uniqueItems':
      return { field: base, message: 'must not contain duplicate values' };
    case 'pattern':
    case 'format':
    case 'minLength':
    case 'maxLength': {
      const shown = JSON.stringify(valueAt(data, problem.instancePath)) ?? '';
      const clipped = shown.length > 80 ? `${shown.slice(0, 77)}...` : shown;
      return { field: base, message: `has an invalid value ${clipped}; see docs/metadata.md for the rule` };
    }
    default:
      return { field: base, message: problem.message ?? 'is invalid' };
  }
}

/**
 * Checks every media file in a server directory against its spec and returns the ones that passed.
 *
 * @param {string} absDir
 * @param {string} relDir
 * @param {string[]} fileNames
 * @param {ValidationError[]} errors
 * @returns {Promise<Record<string, MediaFile>>}
 */
async function checkMedia(absDir, relDir, fileNames, errors) {
  /** @type {Record<string, MediaFile>} */
  const media = {};
  for (const name of fileNames) {
    if (name === METADATA_FILE) continue;
    const rel = `${relDir}/${name}`;
    const dot = name.indexOf('.');
    const kind = name.slice(0, dot);
    const ext = name.slice(dot + 1);
    const spec = MEDIA_SPECS[kind];
    const extFormat = EXTENSION_FORMATS[ext];
    if (!spec || !extFormat) continue;

    if (!spec.formats.includes(extFormat)) {
      errors.push({ file: rel, message: `${kind} accepts ${spec.formats.join(', ')} only` });
      continue;
    }
    if (media[kind]) {
      errors.push({ file: rel, message: `second ${kind} file; keep exactly one of its extensions` });
      continue;
    }

    const absPath = path.join(absDir, name);
    const info = await stat(absPath);
    if (info.size === 0) {
      errors.push({ file: rel, message: 'is empty' });
      continue;
    }
    if (info.size > spec.maxBytes) {
      errors.push({ file: rel, message: `is ${info.size} bytes; ${kind} must be at most ${spec.maxBytes} bytes` });
      continue;
    }

    const bytes = await readFile(absPath);
    const sniffed = sniffFormat(bytes);
    if (sniffed === null) {
      errors.push({ file: rel, message: 'contains unrecognized image data; only PNG, JPEG and WebP are accepted (SVG, GIF and other formats are not)' });
      continue;
    }
    if (sniffed !== extFormat) {
      errors.push({
        file: rel,
        message: `contains ${sniffed} data but the extension says ${extFormat}; re-export the file with the right extension`,
      });
      continue;
    }

    const result = await inspectMedia(bytes, spec);
    if (result.problems.length > 0) {
      for (const problem of result.problems) errors.push({ file: rel, message: `${problem}` });
      continue;
    }
    media[kind] = { file: name, path: absPath, format: sniffed, width: result.width, height: result.height };
  }
  return media;
}

/**
 * Rules that involve more than one server: an address or wildcard belongs to at most one server,
 * and no wildcard may capture another server's address.
 *
 * @param {ServerRecord[]} servers
 * @param {ValidationError[]} errors
 */
function checkAcrossServers(servers, errors) {
  /** @type {Map<string, ServerRecord[]>} */
  const byAddress = new Map();
  for (const server of servers) {
    for (const address of server.metadata.addresses) {
      const claimants = byAddress.get(address) ?? [];
      claimants.push(server);
      byAddress.set(address, claimants);
    }
  }
  for (const [address, claimants] of byAddress) {
    if (claimants.length < 2) continue;
    for (const server of claimants) {
      const others = claimants.filter((other) => other !== server).map((other) => other.id).join(', ');
      errors.push({
        file: `${server.relDir}/${METADATA_FILE}`,
        field: 'addresses',
        message: `"${address}" is also claimed by ${others}; an address can belong to one server only`,
      });
    }
  }

  for (const server of servers) {
    for (const domain of server.metadata.wildcardDomains ?? []) {
      for (const other of servers) {
        if (other === server) continue;
        const clash = (other.metadata.wildcardDomains ?? []).find((o) => matchesWildcard(o, domain) || matchesWildcard(domain, o));
        if (clash) {
          errors.push({
            file: `${server.relDir}/${METADATA_FILE}`,
            field: 'wildcardDomains',
            message: `"${domain}" overlaps the wildcard "${clash}" of ${other.id}`,
          });
        }
        const captured = other.metadata.addresses.find((address) => matchesWildcard(address, domain));
        if (captured) {
          errors.push({
            file: `${server.relDir}/${METADATA_FILE}`,
            field: 'wildcardDomains',
            message: `"${domain}" would capture "${captured}", which belongs to ${other.id}`,
          });
        }
      }
    }
  }
}

/**
 * @param {string} absPath
 * @param {string} rel
 * @param {ValidationError[]} errors
 */
async function readJson(absPath, rel, errors) {
  let text;
  try {
    text = await readFile(absPath, 'utf8');
  } catch {
    errors.push({ file: rel, message: 'is missing' });
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    errors.push({ file: rel, message: `is not valid JSON: ${error instanceof Error ? error.message : String(error)}` });
    return undefined;
  }
}

/**
 * Converts a JSON pointer such as "/addresses/0" into the dotted form used in messages.
 *
 * @param {string} instancePath
 */
function fieldOf(instancePath) {
  if (!instancePath) return '';
  return instancePath
    .split('/')
    .slice(1)
    .reduce((acc, segment) => (/^\d+$/.test(segment) ? `${acc}[${segment}]` : joinField(acc, segment)), '');
}

/**
 * @param {string} base
 * @param {string} key
 */
function joinField(base, key) {
  return base ? `${base}.${key}` : key;
}

/**
 * @param {any} data
 * @param {string} instancePath
 */
function valueAt(data, instancePath) {
  return instancePath
    .split('/')
    .slice(1)
    .reduce((node, segment) => (node === undefined || node === null ? undefined : node[segment]), data);
}
