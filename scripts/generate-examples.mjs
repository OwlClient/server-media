#!/usr/bin/env node
/**
 * Regenerates the synthetic media for servers/example-server. The art is drawn here from plain SVG,
 * so the fixture has no third-party origin and its licence is the repository's own. Run it only when
 * the media specs change; the output is committed.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = path.join(ROOT, 'servers', 'example-server');

/**
 * @param {number} width
 * @param {number} height
 * @param {string} body
 */
function svg(width, height, body) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`,
  );
}

const BRAND = '#2E6CF0';
const DEEP = '#0B0E14';
const ACCENT = '#38BDF8';

const icon = svg(
  64,
  64,
  `<circle cx="32" cy="32" r="30" fill="${BRAND}"/><circle cx="32" cy="32" r="16" fill="none" stroke="#FFFFFF" stroke-width="6"/>`,
);

const logo = svg(
  512,
  512,
  `<polygon points="256,40 452,152 452,360 256,472 60,360 60,152" fill="${BRAND}"/>` +
    `<polygon points="256,128 372,196 372,316 256,384 140,316 140,196" fill="${ACCENT}"/>`,
);

const background = svg(
  1920,
  1080,
  `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${DEEP}"/><stop offset="1" stop-color="#1A1F2E"/></linearGradient></defs>` +
    `<rect width="1920" height="1080" fill="url(#g)"/><circle cx="1500" cy="380" r="300" fill="${BRAND}" fill-opacity="0.12"/>`,
);

const banner = svg(
  1200,
  300,
  `<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${BRAND}"/><stop offset="1" stop-color="${ACCENT}"/></linearGradient></defs>` +
    `<rect width="1200" height="300" fill="url(#b)"/><rect x="48" y="48" width="1104" height="204" rx="24" fill="${DEEP}" fill-opacity="0.35"/>`,
);

await sharp(icon).png({ compressionLevel: 9 }).toFile(path.join(TARGET, 'icon.png'));
await sharp(logo).png({ compressionLevel: 9 }).toFile(path.join(TARGET, 'logo.png'));
await sharp(background).jpeg({ quality: 88 }).toFile(path.join(TARGET, 'background.jpg'));
await sharp(banner).webp({ quality: 85 }).toFile(path.join(TARGET, 'banner.webp'));
console.log(`Wrote example media to ${path.relative(ROOT, TARGET)}`);
