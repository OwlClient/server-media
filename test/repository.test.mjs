import assert from 'node:assert/strict';
import { symlink, unlink, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import sharp from 'sharp';

import { loadRepository } from '../scripts/lib/repository.mjs';
import { addServer, hasError, makeRepo, readMetadata, removeRepo, writeMetadata } from './helpers.mjs';

/** @type {string} */
let root;

beforeEach(async () => {
  root = await makeRepo();
});

afterEach(async () => {
  await removeRepo(root);
});

/** @param {string} id */
const serverDir = (id = 'example-server') => path.join(root, 'servers', id);

describe('valid repository', () => {
  it('passes with the example server and reports its media', async () => {
    const report = await loadRepository(root);
    assert.deepEqual(report.errors, []);
    assert.equal(report.servers.length, 1);
    assert.deepEqual(Object.keys(report.servers[0].media).sort(), ['background', 'banner', 'icon', 'logo']);
  });
});

describe('metadata contract', () => {
  it('rejects unknown fields instead of carrying them silently', async () => {
    const metadata = await readMetadata(root);
    metadata.ownerEmail = 'someone@example.net';
    await writeMetadata(root, 'example-server', metadata);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'unknown field'), JSON.stringify(errors));
  });

  it('rejects an uppercase address and says what the lowercase form is', async () => {
    const metadata = await readMetadata(root);
    metadata.addresses = ['Play.example.net'];
    metadata.primaryAddress = 'Play.example.net';
    await writeMetadata(root, 'example-server', metadata);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'must be lowercase (use "play.example.net")'), JSON.stringify(errors));
  });

  it('rejects ports, schemes and IP literals in addresses', async () => {
    for (const [address, fragment] of [
      ['play.example.net:25565', 'port'],
      ['https://play.example.net', 'scheme'],
      ['203.0.113.10', 'IP addresses'],
    ]) {
      const metadata = await readMetadata(root);
      metadata.addresses = [address];
      metadata.primaryAddress = address;
      await writeMetadata(root, 'example-server', metadata);
      const { errors } = await loadRepository(root);
      assert.ok(hasError(errors, fragment), `${address}: ${JSON.stringify(errors)}`);
    }
  });

  it('rejects an id that is not a safe path segment, including traversal attempts', async () => {
    const metadata = await readMetadata(root);
    metadata.id = '../escape';
    await writeMetadata(root, 'example-server', metadata);
    const report = await loadRepository(root);
    assert.ok(hasError(report.errors, 'id'), JSON.stringify(report.errors));
    assert.equal(report.servers.length, 0, 'a server with an invalid id must not enter the catalog');
  });

  it('requires the id to equal the directory name', async () => {
    const metadata = await readMetadata(root);
    metadata.id = 'other-server';
    await writeMetadata(root, 'example-server', metadata);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'must equal the directory name "example-server"'), JSON.stringify(errors));
  });

  it('rejects a primaryAddress that is not in addresses', async () => {
    const metadata = await readMetadata(root);
    metadata.primaryAddress = 'elsewhere.example.net';
    await writeMetadata(root, 'example-server', metadata);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'must be one of the values listed in addresses'), JSON.stringify(errors));
  });

  it('rejects a hostname under a reserved local suffix', async () => {
    const metadata = await readMetadata(root);
    metadata.addresses = ['play.example.test'];
    metadata.primaryAddress = 'play.example.test';
    await writeMetadata(root, 'example-server', metadata);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'reserved'), JSON.stringify(errors));
  });

  it('rejects a minecraft version outside the closed list', async () => {
    const metadata = await readMetadata(root);
    metadata.minecraftVersions = ['1.7.10'];
    await writeMetadata(root, 'example-server', metadata);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'must be one of'), JSON.stringify(errors));
  });

  it('rejects an http website and a non-hex color', async () => {
    const metadata = await readMetadata(root);
    metadata.website = 'http://example.net';
    metadata.primaryColor = 'blue';
    await writeMetadata(root, 'example-server', metadata);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'website'), JSON.stringify(errors));
    assert.ok(hasError(errors, 'primaryColor'), JSON.stringify(errors));
  });

  it('rejects metadata larger than the size limit before parsing it', async () => {
    const metadata = await readMetadata(root);
    metadata.description = 'x'.repeat(20 * 1024);
    await writeMetadata(root, 'example-server', metadata);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'the limit is'), JSON.stringify(errors));
  });

  it('reports invalid JSON with the parser message', async () => {
    await writeFile(path.join(serverDir(), 'metadata.json'), '{ "id": ');
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'not valid JSON'), JSON.stringify(errors));
  });
});

describe('retired ids', () => {
  it('refuses to reuse an id that was retired', async () => {
    await writeFile(
      path.join(root, 'retired-ids.json'),
      JSON.stringify({
        schemaVersion: 1,
        retired: [{ id: 'example-server', retiredOn: '2026-10-01', reason: 'Test retirement for the suite' }],
      }),
    );
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'was retired'), JSON.stringify(errors));
  });
});

describe('cross-server rules', () => {
  it('rejects the same address claimed by two servers, on both sides', async () => {
    await addServer(root, 'second-server', (m) => {
      m.addresses = ['play.example.net'];
      m.primaryAddress = 'play.example.net';
    });
    const { errors } = await loadRepository(root);
    const claims = errors.filter((e) => e.message.includes('also claimed by'));
    assert.equal(claims.length, 2, JSON.stringify(errors));
  });

  it('rejects a wildcard that would capture another server address', async () => {
    await addServer(root, 'second-server', (m) => {
      m.wildcardDomains = ['example.net'];
    });
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'would capture "play.example.net"'), JSON.stringify(errors));
  });

  it('rejects overlapping wildcard domains', async () => {
    await addServer(root, 'first-wild', (m) => {
      m.wildcardDomains = ['example.org'];
    });
    await addServer(root, 'second-wild', (m) => {
      m.wildcardDomains = ['play.example.org'];
    });
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'overlaps the wildcard'), JSON.stringify(errors));
  });
});

describe('filesystem contract', () => {
  it('rejects a symbolic link used as a media file', async () => {
    const target = path.join(root, 'outside.png');
    await sharp({ create: { width: 64, height: 64, channels: 4, background: '#000' } }).png().toFile(target);
    await unlink(path.join(serverDir(), 'icon.png'));
    await symlink(target, path.join(serverDir(), 'icon.png'));
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'symbolic links are not allowed'), JSON.stringify(errors));
  });

  it('rejects a symbolic link that points at another server directory', async () => {
    await symlink(serverDir(), path.join(root, 'servers', 'linked-server'));
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'symbolic links are not allowed'), JSON.stringify(errors));
  });

  it('rejects unknown files, including hidden files such as .DS_Store', async () => {
    await writeFile(path.join(serverDir(), 'notes.txt'), 'hello');
    await writeFile(path.join(serverDir(), '.DS_Store'), '');
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'notes.txt'), JSON.stringify(errors));
    assert.ok(hasError(errors, '.DS_Store'), JSON.stringify(errors));
  });

  it('rejects subdirectories inside a server directory', async () => {
    await mkdir(path.join(serverDir(), 'assets'));
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'subdirectories are not allowed'), JSON.stringify(errors));
  });

  it('rejects directory names that are not lowercase server ids', async () => {
    await mkdir(path.join(root, 'servers', 'Mixed-Case'));
    await writeFile(path.join(root, 'servers', 'Mixed-Case', 'metadata.json'), '{}');
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'directory name must be a server id'), JSON.stringify(errors));
  });

  it('rejects a server directory without metadata.json', async () => {
    await rename(path.join(serverDir(), 'metadata.json'), path.join(root, 'moved.json'));
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'is missing; every server needs a metadata.json'), JSON.stringify(errors));
  });

  it('rejects loose files directly under servers/', async () => {
    await writeFile(path.join(root, 'servers', 'README.md'), '# nope');
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'only server directories are allowed'), JSON.stringify(errors));
  });
});

describe('media contract', () => {
  it('rejects SVG content even when it is named .png', async () => {
    await writeFile(
      path.join(serverDir(), 'icon.png'),
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'unrecognized image data'), JSON.stringify(errors));
  });

  it('rejects content whose real format does not match the extension', async () => {
    const png = await sharp({ create: { width: 1200, height: 300, channels: 3, background: '#111' } }).png().toBuffer();
    await unlink(path.join(serverDir(), 'banner.webp'));
    await writeFile(path.join(serverDir(), 'banner.jpg'), png);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'the extension says jpeg'), JSON.stringify(errors));
  });

  it('rejects a GIF under any name, because GIF is not on the contract at all', async () => {
    const gif = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#111' } }).gif().toBuffer();
    await writeFile(path.join(serverDir(), 'icon.gif'), gif);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'not part of the server media contract'), JSON.stringify(errors));
  });

  it('rejects an icon whose dimensions are wrong', async () => {
    await unlink(path.join(serverDir(), 'icon.png'));
    await sharp({ create: { width: 65, height: 65, channels: 4, background: '#2E6CF0' } }).png().toFile(path.join(serverDir(), 'icon.png'));
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'is 65x65; the maximum is 64x64'), JSON.stringify(errors));
  });

  it('rejects a file larger than its kind allows', async () => {
    // Random pixels barely compress, so the encoded file is larger than the 64 KiB icon limit.
    const noise = Buffer.alloc(128 * 130 * 4);
    for (let i = 0; i < noise.length; i += 1) noise[i] = (i * 2654435761) & 0xff;
    const bigPng = await sharp(noise, { raw: { width: 128, height: 130, channels: 4 } }).png({ compressionLevel: 0 }).toBuffer();
    await unlink(path.join(serverDir(), 'icon.png'));
    await writeFile(path.join(serverDir(), 'icon.png'), bigPng);
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'must be at most'), JSON.stringify(errors));
  });

  it('rejects two files of the same kind', async () => {
    const png = await sharp({ create: { width: 512, height: 512, channels: 4, background: '#111' } }).png().toBuffer();
    await writeFile(path.join(serverDir(), 'logo.png'), png);
    await writeFile(path.join(serverDir(), 'logo.webp'), await sharp(png).webp().toBuffer());
    const { errors } = await loadRepository(root);
    assert.ok(hasError(errors, 'second logo file'), JSON.stringify(errors));
  });
});
