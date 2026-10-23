import { readFileSync } from 'node:fs';

import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const SCHEMA_DIR = new URL('../../schemas/', import.meta.url);

/**
 * @param {string} name
 */
function loadSchema(name) {
  return JSON.parse(readFileSync(new URL(name, SCHEMA_DIR), 'utf8'));
}

const METADATA_SCHEMA = loadSchema('metadata.schema.json');
export const METADATA_SCHEMA_ID = METADATA_SCHEMA.$id;

const ajv = new Ajv2020({ allErrors: true, strict: true });
addFormats(ajv);
ajv.addSchema(METADATA_SCHEMA);
ajv.addSchema(loadSchema('retired-ids.schema.json'));
ajv.addSchema(loadSchema('catalog.v1.schema.json'));

/**
 * @param {string} id
 */
function requireValidator(id) {
  const validate = ajv.getSchema(id);
  if (!validate) throw new Error(`schema is not registered: ${id}`);
  return validate;
}

export const validateMetadata = requireValidator(METADATA_SCHEMA_ID);
export const validateRetiredIds = requireValidator('https://owlclient.dev/schemas/server-media/retired-ids.v1.json');
export const validateCatalog = requireValidator('https://owlclient.dev/schemas/server-media/catalog.v1.json');

/** Ids are the only input that becomes a path segment, so they are checked before any use. */
export const SERVER_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
