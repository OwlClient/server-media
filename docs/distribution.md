# Distribution

The catalog and its media are static files. They are published to an object-storage bucket and served
through a CDN. There is no application server, and no database, between the repository and the client.

```text
main branch (reviewed, validated)
        │
        ▼  GitHub Actions: publish.yml, environment "media-production"
Cloudflare R2 bucket (public)
        │
        ▼  custom domain + CDN cache
https://media.owlclient.dev/v1/servers.json
https://media.owlclient.dev/servers/<id>/<kind>.<hash>.<ext>
```

## Why this design

- **Static files** are the cheapest thing to serve at any scale and the easiest to cache.
- **R2** has no egress fees, is already part of the Owl stack (`R2_BUCKET_NAME` in the website's
  environment), and speaks the S3 API, so the publish job needs only the standard AWS CLI.
- **No Worker in version 1.** A Worker would only rewrite paths. That adds a deployed component
  without a feature that needs it.

## Published layout

| Path | Contents | Cache-Control |
| --- | --- | --- |
| `/v1/servers.json` | The catalog for API v1. | `public, max-age=300, stale-while-revalidate=3600` |
| `/servers/<id>/<kind>.<hash16>.<ext>` | One media file, named by content. | `public, max-age=31536000, immutable` |

Media is uploaded before the catalog, so a client that reads the catalog never sees a URL that does not
exist yet. The publish job uses `aws s3 sync` **without** `--delete`: old hashed files remain available for
clients that still have an older catalog cached.

## Post-publish verification

After upload, `scripts/verify-published.mjs` downloads the catalog from the public host and every media file it
lists. It compares the byte count and sha256 with the catalog and fails the job on any mismatch, any
non-200 response, or any redirect. A broken deploy shows up in Actions, not in a player's client.

## CORS

Version 1 sends **no** CORS headers. The launcher is a native client and does not need CORS. If a browser
page under `owlclient.dev` must read the catalog, add a CORS rule for that origin only. A wildcard
`Access-Control-Allow-Origin: *` is not set automatically: it is acceptable for public static data, but
it is a decision to make deliberately, not a default.

## Manual configuration

These steps are not automated and must be done by someone with access to the Cloudflare account and the
GitHub organization. Nothing below has been configured by this repository.

1. **Cloudflare R2.** Create a bucket (for example `owl-server-media`). Create an API token with
   read and write access to that bucket only.
2. **Custom domain.** Attach `media.owlclient.dev` to the bucket. The bucket root is the host root, so the
   paths in the catalog resolve as published.
3. **DNS and TLS.** The `owlclient.dev` zone is on Cloudflare nameservers but currently has no address
   records, so `owlclient.dev` does not resolve today. Creating `media.owlclient.dev` through the custom
   domain step is what makes it resolve; keep the proxy enabled so the CDN and TLS terminate there.
4. **Cache Rules.** Create a Cache Rule for `media.owlclient.dev/v1/*` that respects the origin
   `Cache-Control`, and one for `media.owlclient.dev/servers/*` that caches everything. Cloudflare does
   not cache JSON by default.
5. **GitHub environment.** In the repository settings, create the environment `media-production`. Add
   required reviewers. Add the secrets `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_ACCOUNT_ID`, and
   the variable `R2_BUCKET`. Secrets are not used by pull request workflows, only by this environment.
6. **Branch protection on `main`.** Require the `Validate` check and at least one review before merge.
   Without this, the publish job still only runs on `main`, but unreviewed content can reach it.
7. **Repository visibility.** The repository is currently private. The brief calls for it to be public;
   that change is not made by this repository and must be decided by the owners.

Until steps 1 to 5 are done, the publish job fails at the upload step, which is the intended behavior: nothing
is published by accident.
