# API versioning and compatibility

The public contract is the URL path and the JSON shape of the catalog. The version is part of the path,
so an incompatible change never reaches a client that did not ask for it.

## Versions

| Path | Status | Contract |
| --- | --- | --- |
| `/v1/servers.json` | Current | [`schemas/catalog.v1.schema.json`](../schemas/catalog.v1.schema.json) |

`apiVersion` in the response body repeats the path version. `schemaVersion` tracks the version of the
server metadata contract, which can change independently of the API.

## Compatible changes (no new version)

- Adding a field to the catalog or to a server entry.
- Adding a new media kind.
- Adding a value to a closed list (game types, Minecraft versions). Clients must tolerate unknown values.
- Adding an optional field to `metadata.json`.
- Changing the content of an existing entry (new description, new address).

Clients must ignore unknown properties. The catalog schema sets `additionalProperties: true` at the top
level for this reason.

## Breaking changes (new version)

- Removing or renaming a field of the catalog.
- Changing a field's type or meaning.
- Changing the URL pattern of media files.
- Changing the meaning of `version` or of the lookup order in `addresses`.

A breaking change creates `/v2/`. `/v1/` keeps being published until the deprecation period set below has
passed, so clients can migrate on their own schedule.

## Deprecation

When `/v2/` is available, `/v1/` is announced as deprecated in the documentation and in this file, with a
removal date at least six months later. Removal is a pull request that deletes the `v1` build step and
deletes the objects from the bucket.

## Caching

| Resource | Cache-Control | Why |
| --- | --- | --- |
| Catalog | `max-age=300, stale-while-revalidate=3600` | A new server appears within minutes; a stale catalog keeps working during an outage. |
| Media | `max-age=31536000, immutable` | Its URL changes whenever its content changes, so it can never go stale. |

The catalog's `version` field is a hash of its content, without `generatedAt`. Clients compare `version`
to decide whether anything changed. The HTTP `ETag` set by the CDN is only an optimization on top of it.
