/**
 * Shared constants for the Server Media toolchain. Every limit that a contributor can hit
 * lives here so that the docs, the validator and the tests read the same numbers.
 */

export const SERVERS_DIR = 'servers';
export const RETIRED_IDS_FILE = 'retired-ids.json';
export const METADATA_FILE = 'metadata.json';
export const DIST_DIR = 'dist';

export const API_VERSION = 'v1';

/** Public default. Overridable with MEDIA_BASE_URL so that the CDN host can change without a code change. */
export const DEFAULT_MEDIA_BASE_URL = 'https://media.owlclient.dev';

/** Refuse metadata files larger than this before parsing them. */
export const MAX_METADATA_BYTES = 16 * 1024;

/** Decompression-bomb guard for sharp. 4096 x 4096 is the largest accepted input in any media spec. */
export const MAX_INPUT_PIXELS = 4096 * 4096;

/**
 * Servers that exist in the repository for documentation and tests but must never reach
 * the published catalog. They are still validated like any other server.
 */
export const NON_PUBLISHED_IDS = Object.freeze(['example-server']);

/**
 * Media specifications. `aspect` is compared with integer arithmetic, so a 1920x1080 image is
 * accepted and a 1920x1081 one is not. `min` and `max` are inclusive bounds on the input.
 * `output` is what the build writes: every accepted input is re-encoded, which strips metadata
 * and normalizes the format.
 *
 * @typedef {object} MediaSpec
 * @property {string[]} formats  Accepted sniffed formats: png, jpeg, webp.
 * @property {[number, number]} aspect
 * @property {[number, number]} min
 * @property {[number, number]} max
 * @property {number} maxBytes
 * @property {{ format: 'png' | 'webp', width: number, height: number, quality?: number }} output
 * @property {string} purpose
 */

/** @type {Record<string, MediaSpec>} */
export const MEDIA_SPECS = Object.freeze({
  icon: {
    formats: ['png'],
    aspect: [1, 1],
    min: [64, 64],
    max: [64, 64],
    maxBytes: 64 * 1024,
    output: { format: 'png', width: 64, height: 64 },
    purpose: 'Server list and HUD icon. Same 64x64 PNG format Minecraft uses for server-icon.png.',
  },
  logo: {
    formats: ['png', 'webp'],
    aspect: [1, 1],
    min: [512, 512],
    max: [2048, 2048],
    maxBytes: 512 * 1024,
    output: { format: 'png', width: 512, height: 512 },
    purpose: 'Square mark on the server page. Transparency is expected.',
  },
  background: {
    formats: ['png', 'jpeg', 'webp'],
    aspect: [16, 9],
    min: [1920, 1080],
    max: [4096, 2304],
    maxBytes: 2 * 1024 * 1024,
    output: { format: 'webp', width: 1920, height: 1080, quality: 85 },
    purpose: 'Full-width backdrop for the server page.',
  },
  banner: {
    formats: ['png', 'jpeg', 'webp'],
    aspect: [4, 1],
    min: [1200, 300],
    max: [2400, 600],
    maxBytes: 1024 * 1024,
    output: { format: 'webp', width: 1200, height: 300, quality: 85 },
    purpose: 'Wide card in server listings.',
  },
});

export const MEDIA_KINDS = Object.freeze(Object.keys(MEDIA_SPECS));

/** File extensions accepted per sniffed format. */
/** @type {Readonly<Record<string, 'png' | 'jpeg' | 'webp'>>} */
export const EXTENSION_FORMATS = Object.freeze({
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  webp: 'webp',
});

/** Hostnames with these suffixes can never be reached from the public internet. */
export const RESERVED_SUFFIXES = Object.freeze(['.local', '.localhost', '.internal', '.test', '.invalid', '.arpa']);

/** Whole-file names allowed in a server directory, after the metadata file. */
export const ALLOWED_MEDIA_FILE = /^(icon|logo|background|banner)\.(png|jpe?g|webp)$/;
