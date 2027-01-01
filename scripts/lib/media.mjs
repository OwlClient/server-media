import sharp from 'sharp';

import { MAX_INPUT_PIXELS } from './constants.mjs';

/**
 * @typedef {import('./constants.mjs').MediaSpec} MediaSpec
 */

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Identifies the image format from its first bytes. Anything not recognized returns null, which
 * rejects SVG, GIF, HTML, scripts and every other format that is not on the accepted list.
 * The extension is never trusted.
 *
 * @param {Buffer} bytes
 * @returns {'png' | 'jpeg' | 'webp' | null}
 */
export function sniffFormat(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') {
    return 'webp';
  }
  return null;
}

/**
 * EXIF orientations 5 to 8 swap width and height once auto-rotation is applied.
 *
 * @param {number} width
 * @param {number} height
 * @param {number | undefined} orientation
 * @returns {{ width: number, height: number }}
 */
function oriented(width, height, orientation) {
  return orientation !== undefined && orientation >= 5 && orientation <= 8 ? { width: height, height: width } : { width, height };
}

/**
 * Decodes the image fully and checks it against a media spec. Returns problems as readable
 * sentences; an empty list means the file is acceptable.
 *
 * @param {Buffer} bytes
 * @param {MediaSpec} spec
 * @returns {Promise<{ problems: string[], width: number, height: number, animated: boolean }>}
 */
export async function inspectMedia(bytes, spec) {
  /** @type {import('sharp').Metadata} */
  let metadata;
  try {
    metadata = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    // stats() forces a full decode, so a truncated or corrupt file fails here instead of at build time.
    await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS }).stats();
  } catch {
    return { problems: ['is not a readable image, or it is larger than the decoder allows'], width: 0, height: 0, animated: false };
  }

  const animated = (metadata.pages ?? 1) > 1;
  const { width, height } = oriented(metadata.width ?? 0, metadata.height ?? 0, metadata.orientation);
  const problems = [];

  if (animated) problems.push('is animated; only single-frame images are accepted');
  const [aspectW, aspectH] = spec.aspect;
  if (width * aspectH !== height * aspectW) {
    problems.push(`has aspect ratio ${width}:${height}; it must be ${aspectW}:${aspectH}`);
  }
  const [minW, minH] = spec.min;
  const [maxW, maxH] = spec.max;
  if (width < minW || height < minH) {
    problems.push(`is ${width}x${height}; the minimum is ${minW}x${minH}`);
  } else if (width > maxW || height > maxH) {
    problems.push(`is ${width}x${height}; the maximum is ${maxW}x${maxH}`);
  }
  return { problems, width, height, animated };
}

/**
 * Produces the canonical bytes that the catalog publishes. Input is auto-rotated and resized to
 * the spec's output size; the encoder writes no metadata, so EXIF, XMP and text chunks are gone.
 *
 * @param {Buffer} bytes
 * @param {MediaSpec} spec
 * @returns {Promise<Buffer>}
 */
export async function encodeMedia(bytes, spec) {
  const { output } = spec;
  const pipeline = sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize(output.width, output.height, { fit: 'fill', kernel: 'lanczos3' });
  if (output.format === 'png') {
    return pipeline.png({ compressionLevel: 9 }).toBuffer();
  }
  return pipeline.webp({ quality: output.quality ?? 85, effort: 6 }).toBuffer();
}
