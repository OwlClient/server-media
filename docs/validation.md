# Validation

Validation is one pipeline with one rule: a repository that does not pass it does not publish. It runs
locally with `npm run validate`, and in CI on every pull request. The checks run in this order, and all
problems are reported together so that a contributor can fix them in one pass.

| Stage | What it checks | Examples of rejection |
| --- | --- | --- |
| 1. Filesystem | Only real directories under `servers/`; only allowed file names inside each one; no symbolic links; no subdirectories; no hidden files. | `icon.png` is a symlink; `notes.txt`; `.DS_Store`; `servers/Upper/` |
| 2. Metadata | UTF-8 JSON, at most 16 KiB, no byte-order mark. | `is not valid JSON: Unexpected token` |
| 3. Schema | Every field in [metadata.schema.json](../schemas/metadata.schema.json): required fields, types, enums, patterns, lengths, unknown fields. | `Field "socials.discord": has an invalid value` |
| 4. Identity | `id` equals the directory name; the id is not retired; `primaryAddress` is one of `addresses`; no reserved suffixes. | `must equal the directory name "example-server"` |
| 5. Images | File signature (PNG, JPEG or WebP only); extension matches the content; size in bytes; single-frame; full decode; exact aspect; minimum and maximum dimensions. | `contains ... data but the extension says jpeg`; `is 63x63; the minimum is 64x64` |
| 6. Duplicates | Each address belongs to one server; no wildcard overlaps another server's wildcard or captures its address. | `"play.example.net" is also claimed by other-server` |
| 7. Build | The catalog is generated and validated against [catalog.v1.schema.json](../schemas/catalog.v1.schema.json). The build is run twice and the output compared byte for byte. | `diff -r dist ...` reports a difference |

## Reading the output

Each problem names the file first, then the field, then what to do:

```text
servers/foo/metadata.json
  Field "addresses[0]": "Play.Example.net" must be lowercase (use "play.example.net")
```

In GitHub Actions the same problems are also shown as annotations on the pull request, so they appear
next to the line that changed.

## Commands

```bash
npm ci               # install the pinned dependencies
npm run validate     # stages 1 to 6, exit code 1 on any problem
npm test             # unit and integration tests for every rule above
npm run build        # stage 7 for local media, output in dist/
npm run check        # lint, typecheck, test, validate and build, in that order
```

## Security boundaries

- **No code from submissions runs.** Metadata is parsed as data. Images are decoded by libvips inside
  sharp, and only after the file signature has been checked.
- **Paths are never built from user text** except a directory name that has already passed the id rule.
- **Symbolic links are refused** at both levels, so a submission cannot point outside its directory.
- **SVG, HTML and scripts are refused** before any decoder sees them.
- **Decoding has a pixel limit** (4096x4096) to stop decompression bombs.
- **Re-encoding removes metadata**, so private information in an image (GPS, camera serial, comments)
  is not published.

## Known limits

- The validator does not check that a URL is reachable, or that a server's address really resolves.
  Those are review tasks, not offline checks.
- It does not verify that an image is the server's own. That is the contributor's responsibility; see
  [licensing](licensing.md).
