# Maintainer guide

For the people who run this repository. Contributors should read [contributing](contributing.md).

## How the build works

`scripts/build.mjs` does, in order:

1. Runs the full repository validation (`scripts/lib/repository.mjs`). Any problem stops the build.
2. Keeps the servers to publish. With `--publish`, the ids in `NON_PUBLISHED_IDS` (`scripts/lib/constants.mjs`)
   are removed. The example server is the only one today.
3. Re-encodes each image to its canonical size and format, and names it by the first 16 hex characters of
   its sha256.
4. Builds the address index (lowercase hostname → id) and the wildcard list.
5. Computes `version`, a hash of the content without the timestamp.
6. Validates the result against `schemas/catalog.v1.schema.json` before writing.

The timestamp is `SOURCE_DATE_EPOCH` when set, otherwise the time of the HEAD commit. Never the wall clock.
That makes the output reproducible, and CI checks it by building twice and comparing the trees.

## How publication works

`.github/workflows/publish.yml` runs on every push to `main`, and can be started by hand on `main` only.

1. **validate**: the same workflow as pull requests (`validate.yml`), called as a reusable workflow.
2. **publish**, in the `media-production` environment:
   1. build with `--publish`;
   2. upload `dist/servers/` with an immutable cache header and **no** `--delete`;
   3. verify the media on the public host (`--phase media`). If this fails, the catalog is not replaced;
   4. upload `dist/v1/servers.json` with a short cache header;
   5. verify the public catalog (`--phase catalog`), including that its `version` matches the build.

The order matters. A client that reads the catalog must never find a URL that does not exist.

## Adding a field to the metadata

1. Decide whether it is optional. Adding a required field breaks every existing server, so it needs a
   migration, and `schemaVersion` must go to `2`.
2. Add it to `schemas/metadata.schema.json` with a strict type, and with `additionalProperties` still false.
3. If it has rules that JSON Schema cannot express, add them to `scripts/lib/repository.mjs`.
4. If it should reach clients, add it to the catalog in `scripts/lib/catalog.mjs` **and** to
   `schemas/catalog.v1.schema.json`. Adding it to the catalog is a compatible change.
5. Add a test to `test/repository.test.mjs` for both a valid and an invalid value.
6. Update [metadata](metadata.md), and the example in `servers/example-server/metadata.json` if useful.
7. Run `npm run check`.

## Changing a schema

- **Compatible** (new optional field, new value in an open list): a normal pull request.
- **Narrowing** (a stricter pattern, a removed enum value): every existing server is checked against it. Run
  `npm run validate` and fix the affected entries in the same pull request.
- **Breaking** (renaming, removing, or changing the meaning of a field): see below.

## Breaking change

1. Create the new catalog version: `scripts/lib/catalog.mjs` writes `v2/servers.json`, and
   `schemas/catalog.v2.schema.json` is added. Keep the `v1` build.
2. Announce the deprecation in [API versioning](api-versioning.md) with a removal date at least six months
   away.
3. Remove `v1` only after that date, in a pull request that also deletes the old objects from the bucket.

Never change the meaning of a field under the same version. Clients built against it would misread data
silently.

## Recovering a broken publication

| Symptom | What to do |
| --- | --- |
| `verify --phase media` fails | The catalog was **not** replaced; players still see the previous one. Fix the upload (credentials, bucket, custom domain) and re-run the workflow on `main`. |
| `verify --phase catalog` fails after the catalog upload | The public catalog is the new one. Revert the offending commit on `main` with `git revert`, merge, and let publication run again. The media from the bad build stays in the bucket, which is harmless. |
| A server's data was published wrongly | Fix the file, merge, and publish. The catalog refreshes within five minutes. Media changes get a new URL, so nothing needs purging. |
| An image must be removed urgently | Remove the server's directory (or the media file) and publish. Then ask the CDN to purge the old URL, because hashed media is cached for a year. The old hash is still reachable until purged. |
| The whole bucket is wrong | `dist/` is not committed. Check out the last good commit, run `npm run build:publish` there, and upload its output with the same two steps as the publish job. |

Keep in mind that `dist/` is not committed. A rebuild from an old commit reproduces the same bytes, which is
the reason for the reproducibility check.

## Credentials

- The R2 access key lives only in the `media-production` environment. Rotate it at the Cloudflare dashboard and
  update the secret in GitHub.
- Actions are pinned to commit SHAs in `.github/workflows/`. When updating one, update the SHA and the
  version comment together.
- CODEOWNERS refers to `@OwlClient/maintainers`. If that team does not exist, reviewers are not assigned.

## Retiring an id

See [server ids](server-ids.md#retirement). Retirement is permanent. Do not remove an entry from
`retired-ids.json`.

## Dependencies

- `sharp` is pinned exactly. It decides the encoded bytes, so upgrading it can change every media hash. Treat an
  upgrade as a publication event: build, compare, and announce it.
- `ajv` is pinned exactly for the same reason: a different validator can accept or reject different input.
