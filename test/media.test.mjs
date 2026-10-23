import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import sharp from 'sharp';

import { MEDIA_SPECS } from '../scripts/lib/constants.mjs';
import { encodeMedia, inspectMedia, sniffFormat } from '../scripts/lib/media.mjs';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('sniffFormat', () => {
  it('identifies the three accepted formats by their signatures', async () => {
    assert.equal(sniffFormat(await sharp({ create: { width: 2, height: 2, channels: 3, background: '#000' } }).png().toBuffer()), 'png');
    assert.equal(sniffFormat(await sharp({ create: { width: 2, height: 2, channels: 3, background: '#000' } }).jpeg().toBuffer()), 'jpeg');
    assert.equal(sniffFormat(await sharp({ create: { width: 2, height: 2, channels: 3, background: '#000' } }).webp().toBuffer()), 'webp');
  });

  it('returns null for SVG, GIF, HTML and empty input, so they never reach the decoder', () => {
    assert.equal(sniffFormat(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
    assert.equal(sniffFormat(Buffer.from('GIF89a')), null);
    assert.equal(sniffFormat(Buffer.from('<html><script>alert(1)</script>')), null);
    assert.equal(sniffFormat(Buffer.alloc(0)), null);
  });
});

describe('inspectMedia', () => {
  it('accepts an icon of exactly 64x64', async () => {
    const icon = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#2E6CF0' } }).png().toBuffer();
    const result = await inspectMedia(icon, MEDIA_SPECS.icon);
    assert.deepEqual(result.problems, []);
    assert.equal(result.width, 64);
  });

  it('rejects an icon that is one pixel off, naming the size it found', async () => {
    const icon = await sharp({ create: { width: 63, height: 63, channels: 4, background: '#2E6CF0' } }).png().toBuffer();
    const { problems } = await inspectMedia(icon, MEDIA_SPECS.icon);
    assert.ok(problems.some((p) => p.includes('63x63')), problems.join('; '));
  });

  it('checks aspect ratio with integer arithmetic, so 1920x1081 is not 16:9', async () => {
    const off = await sharp({ create: { width: 1920, height: 1081, channels: 3, background: '#111' } }).jpeg().toBuffer();
    const { problems } = await inspectMedia(off, MEDIA_SPECS.background);
    assert.ok(problems.some((p) => p.includes('aspect ratio')), problems.join('; '));
  });

  it('rejects an image below the minimum and one above the maximum', async () => {
    const small = await sharp({ create: { width: 1000, height: 562, channels: 3, background: '#111' } }).jpeg().toBuffer();
    assert.ok((await inspectMedia(small, MEDIA_SPECS.background)).problems.some((p) => p.includes('minimum')));
    // 4352x2448 is 16:9 and above the 4096x2304 maximum, yet still under the decoder pixel limit.
    const huge = await sharp({ create: { width: 4352, height: 2448, channels: 3, background: '#111' } }).jpeg().toBuffer();
    assert.ok((await inspectMedia(huge, MEDIA_SPECS.background)).problems.some((p) => p.includes('maximum')));
  });

  it('rejects animated images', async () => {
    // Identical frames collapse into one in the WebP encoder, so the two frames must differ.
    const dark = await sharp({ create: { width: 512, height: 512, channels: 3, background: '#111' } }).png().toBuffer();
    const light = await sharp({ create: { width: 512, height: 512, channels: 3, background: '#eee' } }).png().toBuffer();
    const animated = await sharp([dark, light], { join: { animated: true } }).webp().toBuffer();
    const { problems, animated: isAnimated } = await inspectMedia(animated, MEDIA_SPECS.logo);
    assert.equal(isAnimated, true);
    assert.ok(problems.some((p) => p.includes('animated')), problems.join('; '));
  });

  it('reports corrupt data as unreadable instead of throwing', async () => {
    const corrupt = PNG_1X1.subarray(0, 40);
    const { problems } = await inspectMedia(corrupt, MEDIA_SPECS.icon);
    assert.ok(problems.some((p) => p.includes('not a readable image')));
  });
});

describe('encodeMedia', () => {
  it('writes the canonical size and format and strips embedded metadata', async () => {
    const withSecret = await sharp({ create: { width: 1920, height: 1080, channels: 3, background: '#123456' } })
      .jpeg()
      .withExif({ IFD0: { ImageDescription: 'owl-secret-marker' } })
      .toBuffer();
    assert.ok(withSecret.includes('owl-secret-marker'), 'fixture must carry the marker');

    const out = await encodeMedia(withSecret, MEDIA_SPECS.background);
    assert.equal(sniffFormat(out), 'webp');
    const meta = await sharp(out).metadata();
    assert.equal(meta.width, 1920);
    assert.equal(meta.height, 1080);
    assert.equal(out.includes('owl-secret-marker'), false, 'metadata must not survive re-encoding');
  });

  it('resizes a larger logo down to the 512 output size', async () => {
    const big = await sharp({ create: { width: 1024, height: 1024, channels: 4, background: '#2E6CF0' } }).png().toBuffer();
    const out = await encodeMedia(big, MEDIA_SPECS.logo);
    const meta = await sharp(out).metadata();
    assert.equal(meta.format, 'png');
    assert.equal(meta.width, 512);
    assert.equal(meta.height, 512);
  });

  it('is byte-for-byte reproducible for the same input', async () => {
    const input = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#2E6CF0' } }).png().toBuffer();
    const first = await encodeMedia(input, MEDIA_SPECS.icon);
    const second = await encodeMedia(input, MEDIA_SPECS.icon);
    assert.ok(first.equals(second));
  });
});
