# SERVER_DISCOVERY.md

Server discovery for the Owl Client: how servers are listed, identified, pinged and shown in the Owl Launcher and inside the game.

This document is a snapshot of the code and of the live endpoints. It was written on **2026-10-24, around 01:50 UTC**, from these checkouts:

| Repository | Local path (relative to `~/Development/projects/owlclient`) | Branch and commit used |
| --- | --- | --- |
| `OwlClient/server-media` | `server-media/` | `main` at `09e77c1` (clean) |
| `OwlClient/launcher` | `launcher/` | `main` at `eae0c42`, 2 commits ahead of `origin/main`, with uncommitted changes in `documentation/integrations/README.md` and `frontend/` (not inspected in depth) |
| `OwlClient/version` (game) | `version/` | `main` at `2d61e75a`, 44 commits ahead of `origin/main` (clean) |
| `OwlClient/website` (API backend) | `website/server/` | checked out locally; the API handlers are read from there |
| `OwlClient/website-dev` (docs site) | `website-dev/` | `main`, 12 commits ahead of `origin/main` |

Labels used in this document:

- **Implemented**: verified in the code.
- **Verified live**: confirmed by a real request on 2026-10-24.
- **Documented contract**: defined by a schema or documentation, not yet proven by a consumer.
- **Planned**: recommended here, not implemented.
- **Unknown**: could not be verified; the cause is stated.

---

## 1. Overview

Three different data sources take part in server discovery today. They are not connected to each other.

| Source | What it is | Who reads it today | Status |
| --- | --- | --- | --- |
| **Server Media catalog** | Static JSON, `https://media.owlclient.dev/v1/servers.json`, built from `servers/<id>/metadata.json` in `server-media`. Contains identity, addresses, versions, game types, colour, links and image references. | **Nothing.** No code in `launcher/` or `version/` references `media.owlclient.dev` or `servers.json`. The docs site (`website-dev`) only mentions the URL in text. | Documented contract, **verified live** (one server, `hylex`). No consumer. |
| **Owl partner API** | Dynamic JSON from the Owl backend, `GET https://api.owlclient.com.br/partner/public/servers?version=<v>`, backed by the database (`partner_servers` table). | The game only (`PartnerServersLoader`, shown in the multiplayer screen). | Implemented in the game. **Verified live**: returns an empty list for `1.8.9` and `1.21.11` right now. |
| **Launcher recent servers** | Local file `recent-servers.json`, written when the game reports a join (`POST /v1/servers/joined`). Icon and player count come from a live ping. | The launcher Home screen (`RecentServers.tsx`). | Implemented. |

Two consequences matter for the next session:

1. The catalog is **not** the list the game shows today. The in-game list comes from the partner API. Whether the catalog is meant to replace the partner API is **Unknown**: the repository says that the client integration is planned, and does not say what happens to the partner API.
2. Server status (online, players, favicon) is **never** part of the catalog. It is obtained by pinging the server, in the game or in the launcher.

---

## 2. System Architecture

```text
                    server-media (GitHub, main)
                    servers/<id>/metadata.json + icon/logo/banner
                                   │  publish.yml (push to main)
                                   ▼
            Cloudflare R2 bucket  ──►  media.owlclient.dev
            /v1/servers.json            (catalog, max-age 300)
            /servers/<id>/<kind>.<hash>.<ext>  (media, immutable)
                                   │
                                   │  NOT CONSUMED by launcher or game (Implemented: absent)
                                   ✕

   Owl backend (website/server, Go)                      api.owlclient.com.br
   partner_servers table ──► GET /partner/public/servers ──►  │
                                                              │ HTTP GET, 5 s timeouts
                                                              ▼
   Game (version/, Java)                                  PartnerServersLoader
   OwlMultiplayerScreen ──merges partner + native servers──► shown in multiplayer list
        │                                                     │
        │ requestPreview(address)  (vanilla ping)             │
        ▼                                                     ▼
   Minecraft server (SLP)  ◄──────── ping ─────────  ServerPingTracker / pings

   Game ──POST /v1/servers/joined──► Launcher broker (local, launcher/internal/broker)
                                            │
                                            ▼
                                 recordServerJoined (launcher/internal/app/recent_servers.go)
                                            │  go refreshServerIcon
                                            ▼
                                 serverping.Ping (launcher/internal/serverping)  ──► Minecraft server (SLP)
                                            │
                                            ▼
                                 recent-servers.json  ──► Home "Recent servers"
```

### Components and files

| Component | File | Status |
| --- | --- | --- |
| Catalog builder | `server-media/scripts/build.mjs`, `server-media/scripts/lib/catalog.mjs` | Implemented |
| Catalog schema | `server-media/schemas/catalog.v1.schema.json` | Documented contract |
| Metadata schema | `server-media/schemas/metadata.schema.json` | Documented contract |
| Media rules | `server-media/scripts/lib/constants.mjs`, `server-media/scripts/lib/media.mjs` | Implemented |
| Post-publish verification | `server-media/scripts/verify-published.mjs`, `server-media/scripts/lib/verify.mjs` | Implemented |
| Publish pipeline | `server-media/.github/workflows/publish.yml` | Implemented (runs on push to `main`) |
| Partner API handler | `website/server/internal/http/handlers/partner_creator.go` (`GetPublicServers`), route at `website/server/internal/http/router.go` (`/partner/public/servers`) | Implemented |
| Partner rotation and validation | `website/server/internal/http/handlers/partner_servers_validation.go` | Implemented |
| Game partner loader | `version/modules/owlclient-core/src/main/java/br/com/owlclient/network/PartnerServersLoader.java` | Implemented |
| Game partner DTO | `version/modules/owlclient-core/src/main/java/br/com/owlclient/network/PartnerServerDTO.java` | Implemented |
| Game multiplayer screen | `version/modules/owlclient-core/src/main/java/br/com/owlclient/screens/outgame/OwlMultiplayerScreen.java` | Implemented |
| Game ping tracker | `version/modules/owlclient-core/src/main/java/br/com/owlclient/screens/outgame/ServerPingTracker.java` | Implemented |
| Game HTTP client | `version/modules/owlclient-core/src/main/java/br/com/owlclient/utils/OwlNetworkClient.java` | Implemented |
| Game multiplayer actions (1.8.9) | `version/modules/owlclient-mc-1.8.9/src/main/java/br/com/owlclient/backend189/Minecraft189MultiplayerActions.java` | Implemented |
| Game multiplayer actions (1.21.11) | `version/modules/owlclient-mc-1.21.11/src/main/java/br/com/owlclient/platform/mc12111/Minecraft12111MultiplayerActions.java` | Implemented |
| Launcher ping (SLP) | `launcher/internal/serverping/serverping.go` | Implemented |
| Launcher recent servers | `launcher/internal/app/recent_servers.go` | Implemented |
| Launcher broker | `launcher/internal/broker/server.go`, `launcher/internal/broker/protocol.go` | Implemented |
| Launcher API origin | `launcher/internal/netpolicy/origin.go` | Implemented |
| Launcher UI for recent servers | `launcher/frontend/src/home/RecentServers.tsx`, `launcher/frontend/src/hooks/useRecentServers.ts` | Implemented |

---

## 3. Canonical Endpoints

| URL | Method | Owner | Status | Notes |
| --- | --- | --- | --- | --- |
| `https://media.owlclient.dev/v1/servers.json` | GET | Server Media | **Verified live**: 200 | The catalog. Cache-Control `public, max-age=300, stale-while-revalidate=3600`. |
| `https://media.owlclient.dev/servers/<id>/<kind>.<hash16>.<ext>` | GET | Server Media | **Verified live**: 200 (logo checked) | Media files. Cache-Control `public, max-age=31536000, immutable`. |
| `https://api.owlclient.com.br/partner/public/servers?version=<v>` | GET | Owl backend | **Verified live**: 200, `{"servers":[]}` for `1.8.9` and `1.21.11` | Partner list. Cache-Control `public, max-age=300`. Unknown `version` returns 400 with a JSON message (from the handler). |
| `https://api.owlclient.com.br/players/online` | GET | Owl backend | Referenced by the launcher (`launcher/internal/app/owl_session.go`), **not verified** in this session | Online player count, not part of discovery. |
| `POST /v1/servers/joined` | POST | Game → launcher broker | Implemented | Local to the machine, not public. Body: `{"name": "...", "address": "host[:port]"}`. |

The API origin is configured in two places: the game (`OwlClient.API_URL`, default `https://api.owlclient.com.br`, `version/modules/owlclient-core/src/main/java/br/com/owlclient/OwlClient.java`) and the launcher (`ProductionAPIOrigin = "https://api.owlclient.com.br"`, `launcher/internal/netpolicy/origin.go`). The launcher only reads an `API_URL` environment override in internal dev builds.

---

## 4. Live API Status

Inspection date: 2026-10-24, about 01:47 UTC. Commands used:

```bash
curl -sS -D headers.txt -o catalog.json -w 'http=%{http_code} size=%{size_download}\n' \
  https://media.owlclient.dev/v1/servers.json
curl -sS -o p.json -w '%{http_code} %{size_download}\n' \
  'https://api.owlclient.com.br/partner/public/servers?version=1.21.11'
```

### Server Media catalog

| Check | Result |
| --- | --- |
| HTTP status | 200 |
| `Content-Type` | `application/json; charset=utf-8` |
| `Cache-Control` | `public, max-age=300, stale-while-revalidate=3600` |
| `ETag` | `"5975ca97085e44851b6379de375bc480"` (CDN ETag, **not** the catalog `version`) |
| `Last-Modified` | `Sat, 24 Oct 2026 01:13:15 GMT` |
| `cf-cache-status` | `DYNAMIC` (see section 11) |
| Size | 2050 bytes |
| Top-level keys | `apiVersion`, `schemaVersion`, `generatedAt`, `version`, `mediaBaseUrl`, `addresses`, `wildcardDomains`, `servers` |
| `apiVersion` | `"v1"` |
| `schemaVersion` | `1` |
| `generatedAt` | `2026-10-24T01:11:54.000Z` |
| `version` | `f282521f8e34b618` |
| `mediaBaseUrl` | `https://media.owlclient.dev` |
| Servers | 1 (`hylex`) |
| Addresses | 2 (`hylex.gg`, `original.hylex.gg`, both to `hylex`) |
| Wildcard domains | 0 |
| Schema validation (`catalog.v1.schema.json`, Ajv 2020, `strict: true`, formats) | **Valid** |
| `version` recomputed as sha256 of `{servers, addresses, wildcardDomains}`, first 16 hex | **Matches**: `f282521f8e34b618` |

The recomputation confirms the documented rule: `version` is a content hash that **does not** include `generatedAt`. It does include media, so a new image changes `version` even when the text is the same.

### Media file

`https://media.owlclient.dev/servers/hylex/logo.8c89ece6bb204320.png`: HTTP 200, `content-type: image/png`, `content-length: 24151`, `cache-control: public, max-age=31536000, immutable`, `cf-cache-status: DYNAMIC`. The downloaded bytes have sha256 `8c89ece6bb2043203c8a98b03308d364c0266249e220875957fc36e832c94d8d`, which equals the catalog value.

### Partner API

| Request | HTTP | Body |
| --- | --- | --- |
| `?version=1.21.11` | 200, `content-type: application/json; charset=utf-8`, `cache-control: public, max-age=300` | `{"servers":[]}` |
| `?version=1.8.9` | 200 | `{"servers":[]}` |

The lists are empty. An empty list here means no active partner server has `show_in_client` enabled for that version. It does **not** mean the endpoint is broken.

---

## 5. Catalog Contract

Source of truth: `server-media/schemas/catalog.v1.schema.json` and `server-media/scripts/lib/catalog.mjs`.

### Top level

| Field | Type | Meaning |
| --- | --- | --- |
| `apiVersion` | `"v1"` (const) | Version of the **public API**. Repeats the URL path. Clients must check it first. |
| `schemaVersion` | `1` (const) | Version of the **metadata contract** (`metadata.schema.json`) the entries were built from. It can change without a new API version. |
| `generatedAt` | RFC 3339 UTC string | When the build ran. Taken from `SOURCE_DATE_EPOCH` or the HEAD commit time, never the wall clock. Not part of `version`. |
| `version` | 16 lowercase hex characters | **Content identifier.** sha256 of `JSON.stringify({servers, addresses, wildcardDomains})`, first 16 characters. The documented rule for "did anything change". |
| `mediaBaseUrl` | absolute `https://` URL | Media paths are resolved against it. |
| `servers` | array | One entry per published server, sorted by `id`. |
| `addresses` | object: hostname → server id | Exact-match index, sorted by hostname. |
| `wildcardDomains` | array of `{domain, id}` | Wildcard index, sorted by `domain`. Empty today. |

The top level has `additionalProperties: true`. Clients must ignore unknown fields.

### Four different version fields

| Field | Changes when | Used for |
| --- | --- | --- |
| `apiVersion` | A breaking change to the API (new path `/v2/`) | Choosing the parser |
| `schemaVersion` | The metadata contract changes | Knowing how the entries were built |
| `version` | Any entry, address or wildcard changes (including media) | Deciding whether to replace the stored copy |
| `generatedAt` | Every build, even with no content change | Information only; never compare it to decide freshness |

The HTTP `ETag` is generated by the CDN. It is an optimisation and **not** the catalog `version`. The repository documentation says the same (`docs/api-versioning.md`).

### Server entry

Required by the schema: `id`, `name`, `description`, `addresses`, `primaryAddress`, `minecraftVersions`, `gameTypes`, `primaryColor`, `media`. Optional: `wildcardDomains`, `website`, `socials`. The `media` object allows only the keys `icon`, `logo`, `background`, `banner`, and the schema marks it `additionalProperties: false`.

Entries are built from `metadata.json` by `buildServerEntry` (`server-media/scripts/lib/catalog.mjs`):

- `primaryColor` is uppercased.
- `socials` keys are sorted.
- `website`, `wildcardDomains` and `socials` are omitted when empty.
- `media` contains only the kinds that exist.

### Example (verified live, 2026-10-24)

This is the real entry, copied from the live response and shortened for the media block:

```json
{
  "apiVersion": "v1",
  "schemaVersion": 1,
  "generatedAt": "2026-10-24T01:11:54.000Z",
  "version": "f282521f8e34b618",
  "mediaBaseUrl": "https://media.owlclient.dev",
  "servers": [
    {
      "id": "hylex",
      "name": "Hylex",
      "description": "Brazilian Minecraft Java Edition network with BedWars, Duels, The Bridge, Academy practice modes and player clans.",
      "addresses": ["hylex.gg", "original.hylex.gg"],
      "primaryAddress": "hylex.gg",
      "minecraftVersions": ["1.8.9", "1.21.11"],
      "gameTypes": ["Minigames", "PvP"],
      "primaryColor": "#314E9A",
      "website": "https://hylex.gg",
      "socials": {
        "discord": "https://discord.gg/hylex",
        "tiktok": "https://www.tiktok.com/@hylexoficial",
        "x": "https://twitter.com/HylexMC",
        "youtube": "https://www.youtube.com/channel/UCZmIJ5CZXYt-pTVfVwpMjFA"
      },
      "media": {
        "icon":  { "url": "https://media.owlclient.dev/servers/hylex/icon.512aaba0d7352d78.png", "sha256": "512aaba0d7352d78b97f54b565d2cb7f2964f304e1345b606228655ba48776fa", "bytes": 7005, "width": 64, "height": 64, "contentType": "image/png" },
        "logo":  { "url": "https://media.owlclient.dev/servers/hylex/logo.8c89ece6bb204320.png", "sha256": "8c89ece6bb2043203c8a98b03308d364c0266249e220875957fc36e832c94d8d", "bytes": 24151, "width": 512, "height": 512, "contentType": "image/png" },
        "banner": { "url": "https://media.owlclient.dev/servers/hylex/banner.b7688e39c974cabb.webp", "sha256": "b7688e39c974cabb0019ccd9d88e4de84551813960b066e559227d481a458c5b", "bytes": 69638, "width": 1200, "height": 300, "contentType": "image/webp" }
      }
    }
  ],
  "addresses": { "hylex.gg": "hylex", "original.hylex.gg": "hylex" },
  "wildcardDomains": []
}
```

The `version` field shown is from the live response at the time of inspection. The catalog changes whenever a server is merged, so treat the values as a snapshot.

### Media model

| Kind | Source file names | Aspect | Output | Input limit |
| --- | --- | --- | --- | --- |
| `icon` | `icon.png` | 1:1, exactly 64×64 | PNG 64×64 | 64 KiB |
| `logo` | `logo.png`, `logo.webp` | 1:1, 512–2048 px | PNG 512×512 | 512 KiB |
| `background` | `background.png/jpg/jpeg/webp` | 16:9, 1920×1080 to 4096×2304 | WebP 1920×1080, quality 85 | 2 MiB |
| `banner` | `banner.png/jpg/jpeg/webp` | 4:1, 1200×300 to 2400×600 | WebP 1200×300, quality 85 | 1 MiB |

Each published asset has `url`, `sha256` (of the **re-encoded** bytes), `bytes`, `width`, `height` and `contentType` (`image/png` or `image/webp`). The file name is `<kind>.<sha256[0:16]>.<ext>`. Source: `server-media/scripts/lib/constants.mjs`, `server-media/scripts/lib/catalog.mjs`, `server-media/scripts/lib/media.mjs`.

### Partner server entry (in-game model)

The partner API returns a different shape. `PartnerServerDTO` (`version/modules/owlclient-core/src/main/java/br/com/owlclient/network/PartnerServerDTO.java`) has `id`, `name`, `description`, `iconUrl`, `ip`, `website`, `supportedVersions`, `isFeatured`. The backend also returns `ownerNickname` and `ownerUuid`, which the DTO does not declare, so Gson ignores them.

Fields the game actually uses:

| Field | Used for |
| --- | --- |
| `ip` | Required (entries without it are dropped). The address pinged and joined. |
| `name` | Row title (falls back to `ip` when blank). |
| `description` | Row text when the server is not reachable. |
| `isFeatured` | Sort priority and bypasses the local "hide" list. |

Fields returned but **not used** by the game: `iconUrl` (the row icon comes from the vanilla ping favicon), `website`, `ownerNickname`, `ownerUuid`, `supportedVersions` (the server already filters by the `version` query). This was confirmed by searching `version/modules` for each field.

---

## 6. Server Entry and Media Models

Two independent models of a server exist, and they do not map one to one:

| Concept | Server Media entry | Partner API entry | Game row (`MultiplayerServerEntry`) |
| --- | --- | --- | --- |
| Stable identity | `id` (slug) | `id` (numeric) | `partner:<normalized ip>` for partner rows |
| Address | `addresses[]`, `primaryAddress` | `ip` (may include `:port`) | `address` |
| Versions | `minecraftVersions` (`1.8.9`, `1.21.11`) | `supportedVersions` (18 values) | not stored |
| Game types | `gameTypes` (closed list) | not present | not present |
| Colour | `primaryColor` | not present | not present |
| Images | `media.icon/logo/background/banner` | `iconUrl` (not used) | `icon()` from ping |

The version vocabularies are different. The partner API accepts `1.8.9`, `1.18.2`, `1.19`–`1.19.4`, `1.20`–`1.20.6`, `1.21`, `1.21.1`, `1.21.2` and `1.21.11` (`partner_servers_validation.go`). The Server Media schema accepts only `1.8.9` and `1.21.11`. This is a real divergence (section 18).

---

## 7. HTTP Request Examples

### A. Terminal diagnostics

```bash
# Fetch the catalog and keep the headers
curl -sS -D headers.txt -o catalog.json \
  -H 'User-Agent: OwlClient-Diagnostics/0.1 (+https://owlclient.dev)' \
  https://media.owlclient.dev/v1/servers.json

# Check the API version before reading anything else
jq -r '.apiVersion, .schemaVersion, .version, .generatedAt' catalog.json

# List servers
jq -r '.servers[] | "\(.id)\t\(.name)\t\(.primaryAddress)\t\(.minecraftVersions | join(","))"' catalog.json

# Look up an address (exact match, then wildcards) — same rules as client-integration.md
ADDR=original.hylex.gg
jq -r --arg a "$ADDR" '.addresses[$a] // "no exact match"' catalog.json

# Inspect one media reference and check its hash
URL=$(jq -r '.servers[0].media.logo.url' catalog.json)
curl -sS -o logo.bin "$URL"
shasum -a 256 logo.bin | cut -c1-64
jq -r '.servers[0].media.logo.sha256' catalog.json

# Partner list for a version (dynamic, not part of the catalog)
curl -sS 'https://api.owlclient.com.br/partner/public/servers?version=1.21.11' | jq .
```

### B. Owl Launcher (Go)

The launcher does not fetch the catalog. It fetches nothing from `media.owlclient.dev`. The only outbound discovery call it makes is the Server List Ping inside `serverping.Ping`, and only for recent servers.

Recommended flow for a future catalog consumer (**Planned**):

1. Build an `http.Client` with a 5 s timeout and `User-Agent: OwlClient/<launcher version>`.
2. `GET https://media.owlclient.dev/v1/servers.json` with `If-None-Match` set to the stored ETag.
3. On `200`, parse with a strict decoder that rejects unknown `apiVersion`, validates `version` against the body hash, then stores the body and the `version`.
4. On `304`, keep the stored copy.
5. On any failure, keep the stored copy and try again later.

The launcher already has the building blocks: `netpolicy.APIOrigin()`, `safefs.AtomicWritePrivateFile` (used for `recent-servers.json`), and the Server List Ping in `internal/serverping`.

### C. Owl Client inside the game (Java)

The game already performs an HTTP GET to the partner API through `OwlNetworkClient`:

```text
GET {OwlClient.apiUrl()}/partner/public/servers?version={PlatformRegistry.client().getGameVersion().getVersionString()}
User-Agent: OwlClient/<version>            (userAgent(String) in OwlNetworkClient)
Connect timeout: 5000 ms, read timeout: 5000 ms
Response cap: 1 MiB (MAX_RESPONSE_BYTES)
Authorization: none (get(url, false))
```

Catalog consumption would follow the same pattern. The `OwlNetworkClient` User-Agent is `OwlClient/<version>` and not `Java/*`. This matters because Cloudflare bot management on Owl domains blocks the default JVM agent (`docs/client-integration.md`).

---

## 8. Address Resolution Algorithm

### Documented rule (Planned in the client)

Source: `server-media/docs/client-integration.md`, sections "Lookup" and "Known limits of version 1". The rule is documented but **not implemented** in the launcher or the game.

```text
resolve(typed):
  # 1. Normalize
  h = trim(typed)
  h = lowercase(h)
  if h has a port suffix ":<digits>" then h = remove it
  if h ends with "." then h = remove the trailing dot
  # (IPv6 literals and schemes are not valid input; reject them before this step)

  # 2. Exact match wins
  if h in catalog.addresses then return catalog.addresses[h]

  # 3. Wildcards: longest matching suffix
  best = null
  for entry in catalog.wildcardDomains:
    if h == entry.domain or h ends with "." + entry.domain:
      if best is null or len(entry.domain) > len(best.domain): best = entry
  if best then return best.id

  # 4. No server media for this address
  return null
```

Notes on the rule:

- **Ports are ignored.** The catalog has one identity per hostname (`client-integration.md`, "Ports are ignored").
- **Exact matches always beat wildcards.**
- The validator guarantees that no address belongs to two servers, and that no wildcard overlaps another wildcard or captures another server's address (`server-media/scripts/lib/repository.mjs`, `checkAcrossServers`). So step 2 and step 3 cannot conflict.

### Examples against the live catalog (`version` `f282521f8e34b618`)

| Typed input | After normalization | Result |
| --- | --- | --- |
| `hylex.gg` | `hylex.gg` | `hylex` (exact) |
| `HYLEX.GG.` | `hylex.gg` | `hylex` (exact) |
| `original.hylex.gg:25565` | `original.hylex.gg` | `hylex` (exact) |
| `play.hylex.gg` | `play.hylex.gg` | no match: no wildcard is published |
| `1.2.3.4` | rejected | IP addresses cannot be catalog addresses (`hosts.mjs`) |
| `hylex.net` | `hylex.net` | no match (third-party listings show this address; it is not an official Hylex address and is not in the catalog) |

### Current behaviour of the game and the launcher (Implemented, not via the catalog)

- The **launcher** parses addresses with `serverping.ParseAddress`: host (letters, digits, hyphens, dots, ≤253 characters) with an optional port 1–65535. It keeps the port, and the stored `address` is `host` or `host:port`.
- The **game** merges partner rows with native rows by comparing `normalized(address)` (trim and lowercase, **no port removal**) in `OwlMultiplayerScreen.mergeEntries`. A partner `ip` of `host:25565` and a native server `host` therefore do not match, and both rows appear.

---

## 9. Static Metadata vs Live Server Status

The catalog says which servers exist and how to describe them. It does **not** say whether they are online.

A server in the catalog may be offline, unreachable from the player's network, full, or serving another Minecraft version. No field in the catalog can represent that, and it must not try.

### Status sources today

| Consumer | Mechanism | Details |
| --- | --- | --- |
| Game, multiplayer screen | Vanilla ping through `requestPreview`, then `ServerPingTracker` | 1.8.9: `Minecraft189MultiplayerActions.requestPreview` creates a `ServerData` and calls `ServerPingService`, which runs the vanilla `OldServerPinger` (hooked by `OldServerPingerTransformer`) on a shared, unbounded cached thread pool, one `OldServerPinger` per screen. 1.21.11: `Minecraft12111MultiplayerActions.requestPreview` creates a native server and calls `pingOrFail`. |
| Game, pending state | `ServerPingTracker` | `-2` means pinging, and the same value is used for "no data" in `mergeEntries` (`ping == null ? -2L`). **Pinging and unknown are not distinguished.** |
| Launcher, recent servers | `serverping.Ping` (Server List Ping, protocol 47) | `launcher/internal/serverping/serverping.go`. 4 s timeout (`refreshServerIcon` uses `pingServer`), status response capped at 256 KiB, favicon accepted only when it is a PNG of at most 64 KiB and at most 256×256 px. SRV record followed when no port is given. |

### Rules the current code follows

- A failed ping in the launcher returns early and **keeps** the existing icon and player count (`refreshServerIcon`).
- A failed partner fetch in the game keeps the previous partner list (`PartnerServersLoader`, `result = cache != null ? cache : empty`).

### Recommended architecture (Planned)

1. The catalog (or the partner API) supplies **metadata only**.
2. A separate status layer pings each server, outside the render thread and outside the UI thread.
3. Each server has an explicit state: `unknown` (never pinged), `pinging`, `online` (with players and latency), `offline` (a ping failed). `unknown` must not render as `offline`.
4. A failed ping updates the state. It never deletes the server or its metadata.
5. A server that disappears from the catalog is removed only after a successful catalog fetch that no longer contains it. A failed fetch never removes servers.
6. The UI never assumes that every catalog entry is online.

---

## 10. Media Loading and Cache

### What exists today

- **Game**: the row icon is the vanilla server favicon from the ping (`ping.icon()`). Partner `iconUrl` is not loaded.
- **Launcher**: recent-server favicons are stored as bytes inside `recent-servers.json` (base64 in JSON for the UI, `data:image/png;base64,...`). Limits: 8 entries per account, 64 in total, a file of at most 4 MiB (`recent_servers.go`).
- **Server Media media** (`icon`, `logo`, `background`, `banner`): published, verified, **not loaded by any client** (**Implemented: absent**).

### Documented strategy (Planned)

From `docs/client-integration.md`:

- Load media **when a server is shown**, not at startup. Never download every banner at start.
- Store media by its `sha256`. A URL with a given hash never changes, so it never needs revalidation.
- Use a cached copy only when its `sha256` equals the one in the current catalog entry.
- Fallback order: the catalog URL → the Owl default for that kind (when the entry has no media) → a cached copy with the same hash (when the download fails) → the local fallback bundled with the client.

### Recommended additions (Planned)

- A bounded cache directory with a size limit and least-recently-used eviction.
- One download at a time per URL; a failed download is not retried in a loop (back-off).
- Verify the downloaded bytes against `bytes` and `sha256` before using them.
- Decode only after the hash check. Reject any content type other than `image/png` or `image/webp`.
- The Owl Client has no tablist consumer. The documentation says that tablist media is not part of version 1 (`media-specifications.md`). Do not add it without a new kind and spec.

---

## 11. Catalog Refresh and HTTP Caching

### Server Media

| Resource | Header in production | Policy |
| --- | --- | --- |
| Catalog | `public, max-age=300, stale-while-revalidate=3600` | A new server appears within minutes. A stale copy keeps working during an outage. |
| Media | `public, max-age=31536000, immutable` | Content-addressed names. The URL changes when the content changes. |

Observed: the catalog has an `ETag` (CDN-generated). **No client code sends `If-None-Match` today** (no consumer exists).

**Observed `cf-cache-status: DYNAMIC`** for both the catalog and a media file, on the first request and on a repeated request. Cloudflare does not cache JSON by default, and `distribution.md` lists a Cache Rule for `media.owlclient.dev/v1/*` as a manual step. **Unknown:** whether that Cache Rule exists. The repository does not record it. The check to do is in the Cloudflare dashboard, or by repeating the request until a `HIT` appears.

### Refresh policy for a future consumer (Planned)

1. Request the catalog at most once per 5 minutes while the process runs (matches `max-age`). No polling loop.
2. Send `If-None-Match` with the stored ETag. Treat `304` as "unchanged".
3. After a `200`, compare `version` with the stored one. Replace the stored copy only when `version` changed.
4. Persist the last valid catalog on disk. On startup, use it immediately and refresh in the background.
5. If the fetch fails, keep using the stored catalog.

Do not treat the ETag as the content version. The ETag identifies the bytes the CDN served, and `version` identifies the content.

### Partner list (Implemented)

- Server cache header: `public, max-age=300`.
- Game in-memory cache: 5 minutes (`CACHE_TTL_MS`), single-thread executor (`OwlPartnerServers`), concurrent callers wait on the same request (`waiting` list), forced refresh on explicit refresh.
- Rotation on the server: featured servers always appear. The remaining slots (up to `partnerServersVisibleCap = 3` in total) are a shuffle of the non-featured servers, seeded by the current 5-minute window (`rotatePartnerServers`). **The response can change at every 5-minute boundary**, so two clients may see different non-featured servers at the same time.

---

## 12. Error Handling and Fallbacks

### Partner fetch (Implemented)

| Situation | Code path | Result |
| --- | --- | --- |
| HTTP non-2xx | `OwlNetworkClient.get` throws `HttpError` | "API offline" log; previous cache kept; if no cache, an **empty list is cached for 5 minutes** |
| Network error, timeout (5 s) | `IOException` | Same as above |
| Response larger than 1 MiB | `IOException("Owl HTTP response exceeds limit")` | Same as above |
| 200 with invalid JSON | `parse` catches the exception and returns an empty list | **The empty list replaces the previous cache** (see gap G1) |
| 200 with `{"servers":[]}` | valid | Empty list is cached (legitimate) |
| Entry without `ip` | dropped by `parse` | Other entries kept |

### Diagnostic table

| Failure | What it can mean | How to tell it apart from a server failure | What the launcher or game should do | Retry? | Use cache or local fallback? |
| --- | --- | --- | --- | --- | --- |
| DNS unavailable | No network, or resolver problem | Other domains also fail; `curl` exit code 6 | Keep stored data; show "catalog unavailable" | Yes, with back-off | Yes |
| Timeout (5 s) | Slow network or outage | Repeats; `curl` exit 28 | Same | Yes, with back-off | Yes |
| HTTP 403 | Edge rule blocked the client (for example a `Java/*` User-Agent on Owl domains) | Response body is an edge error page, not JSON | Treat as a client bug; log the User-Agent | No automatic loop | Yes |
| HTTP 404 | Wrong path or API version | Only the catalog path fails | Stop and report; the catalog URL changed | No | Yes |
| HTTP 429 | Rate limit | `Retry-After` header | Honour `Retry-After` | After the header's delay | Yes |
| HTTP 5xx | Origin or CDN failure | Repeats across requests | Back-off, keep stored data | Yes, with back-off | Yes |
| Invalid JSON | Corrupt or non-JSON response (for example an HTML page) | Body does not start with `{` | Reject; keep stored catalog | Yes, later | Yes |
| Unknown `apiVersion` | Consumer older than the API | `apiVersion` is not `"v1"` | Refuse the document; keep stored catalog | No, until an update | Yes |
| Unexpected schema | Incompatible change | Schema validation fails | Refuse; keep stored catalog | No, until an update | Yes |
| Empty catalog (`servers: []`) | Nothing published, or a real empty state | Valid schema, zero entries | Accept it as valid. Keep the warning in logs | Normal refresh | No |
| Hostname without match | Server not in the catalog | `addresses` has no entry; no wildcard matches | Show the server without media | No | Not applicable |
| Invalid media URL | Corrupt catalog entry | Not `https://`, or outside `mediaBaseUrl` | Skip that media kind | No | Yes |
| Hash mismatch | Corrupt or tampered download | `sha256` of the bytes differs | Discard the download; use the cached copy or the fallback | Once | Yes |
| Asset read failure | Corrupt file on disk | Decode fails | Delete the cache entry; use the fallback | Once | Yes |
| Ping failure | The server is down or unreachable | Only the ping fails; the catalog still has the server | Mark the **status** offline or unknown; keep metadata and media | Yes, later | Keep last known status, labelled as stale |

Rules that follow from the table:

- A ping failure never removes a server from a list.
- A catalog failure never removes a server from a list.
- A server disappears only after a successful catalog fetch no longer lists it.

---

## 13. Launcher Integration

### Implemented

| Capability | Where |
| --- | --- |
| Receive join reports from the game | `launcher/internal/broker/server.go` (`/v1/servers/joined` → `ServerJoined`) |
| Validate and store a recent server | `recordServerJoined`, `launcher/internal/app/recent_servers.go` |
| Refresh the favicon and player count after a join | `refreshServerIcon` (`go`-routine, `pingServer` with 4 s timeout) |
| List recent servers for the active account | `GetRecentServers` → `RecentServerView` (`iconDataUrl`, `players`, `lastJoinedAt`) |
| Remove a recent server | `RemoveRecentServer` |
| Show them on Home | `launcher/frontend/src/home/RecentServers.tsx`, `launcher/frontend/src/hooks/useRecentServers.ts`, `launcher/frontend/src/pages/Launcher.tsx` |
| Server List Ping | `launcher/internal/serverping/serverping.go` |
| Address validation shared with "join on start" | `serverping.ParseAddress` (comment: "the same rule the game's launcher option applies") |
| Persistent storage | `recent-servers.json` in the profile root, written with `safefs.AtomicWritePrivateFile` (permissions 0700 directory) |

### Absent (Implemented: absent)

- No code reads the partner API.
- No code reads `media.owlclient.dev` or the catalog.
- No server list screen exists in the launcher. The Home "Recent servers" list is fed only by joins.

### Recommended integration (Planned)

- A package such as `internal/serverdirectory` (**name is a suggestion, it does not exist**) that owns the catalog HTTP client, the stored catalog, and the lookup from address to server id.
- Keep metadata and status in separate types.
- Run the catalog fetch and the pings in goroutines with bounded concurrency. Emit `EventRecentServersChanged`-style events to refresh the UI, the same way recent servers already do.
- Keep the Server List Ping in `serverping`.
- Keep the stored file in the profile root with the same atomic write helper.

---

## 14. In-Game Integration

### Implemented

| Capability | Where |
| --- | --- |
| Partner list fetch (5 min cache, single flight) | `PartnerServersLoader.java` |
| Partner DTO | `PartnerServerDTO.java` |
| Merge of partner rows with native rows | `OwlMultiplayerScreen.mergeEntries` |
| Load native servers (`servers.dat`) | `actions().loadServers(...)` in `OwlMultiplayerScreen` |
| Per-partner ping | `requestPartnerPings` → `actions().requestPreview(address, ...)` |
| Hide a partner row locally | `DismissedPartnerServers` (file `owlclient/dismissed_partner_servers.json` in the game directory); featured partners cannot be hidden |
| Ping state projection | `ServerPingTracker` (`-2` while pinging, the native ping otherwise) |
| HTTP client | `OwlNetworkClient` (`get`, `post`, 5 s timeouts, 1 MiB cap, `User-Agent: OwlClient/<version>`) |
| Preview while typing an address | `OwlMultiplayerFormScreen.requestPreview` |
| Threading to the UI | `PlatformRegistry.client().executeOnMainThread(...)` in the partner callback |

### Absent (Implemented: absent)

- No catalog client.
- No use of `iconUrl`, `website`, `ownerNickname`, `supportedVersions` from the partner API.
- No media loading from Server Media.
- No address index from the catalog.

### Recommended integration (Planned)

- Put the catalog client next to `PartnerServersLoader` in `br.com.owlclient.network`, using the same `OwlNetworkClient`. Do not add a second HTTP stack.
- Persist the catalog under the game directory, the way `DismissedPartnerServers` does.
- Keep the render thread free of network calls. Use the same single-thread executor pattern.
- Decide, before implementing, whether the partner API or the catalog is the source for the list. Doing both causes duplicate rows (section 18).

---

## 15. Minecraft 1.8.9 vs 1.21.11

Shared code: the `owlclient-core` module contains the HTTP client, the partner loader, the screen, and the ping tracker. Both versions run that code.

Different code: the platform adapters.

| Aspect | 1.8.9 (`owlclient-mc-1.8.9`) | 1.21.11 (`owlclient-mc-1.21.11`) |
| --- | --- | --- |
| Multiplayer actions class | `Minecraft189MultiplayerActions` (package `backend189`) | `Minecraft12111MultiplayerActions` (package `platform.mc12111`) |
| Server model | `net.minecraft.client.multiplayer.ServerData` | a native server object created by reflection (`newServer`) |
| Preview ping | `ServerPingService` with the vanilla pinger, then immediate callback | `pings.begin(...)` then deferred `pingOrFail` in `pendingPings` |
| Engine hooks | ASM transformers: `ServerListTransformer` (class `bdf`, `ServerList`), `OldServerPingerTransformer` (class `bdg`, `OldServerPinger`) in `version/modules/engine-1.8.9` | Reflection-based adapter; no ASM server-list transformer for this path (**Unknown** whether one exists elsewhere in the 1.21.11 engine) |
| Connect | `GuiConnecting`-style flow with a world-leave step (`#010` comment) | `OwlModernScreenHooks.connectMultiplayerServer` |
| Version string in `User-Agent` | `OwlClient/<version>` (same code) | same |
| Partner API version parameter | `1.8.9` (allowed) | `1.21.11` (allowed) |
| Catalog schema version values | `1.8.9` | `1.21.11` |

Things not verified for this document:

- Whether the Java runtime of the 1.8.9 build supports every HTTP call the shared core makes. The shared code is compiled for the 1.8.9 engine, but this session did not build or run it.
- Whether the 1.8.9 and 1.21.11 platform adapters report the same favicon behaviour.

---

## 16. Security and Performance

### Controls that exist (Implemented)

- Timeouts: 5 s connect and read for partner requests (`OwlNetworkClient.get`).
- Response size limit: 1 MiB in the game (`MAX_RESPONSE_BYTES`), 256 KiB for the status response and 64 KiB for favicons in the launcher (`serverping`).
- Favicon validation: must decode as PNG, at most 256×256 px (`decodeFavicon`).
- Address validation in the launcher: host pattern, port range 1–65535, before any use in an argument vector (`ParseAddress`).
- Address validation in the backend: no scheme, valid port, hostname regex (`normalizeServerAddress`).
- Catalog validation in the build: strict JSON Schema, strict mode, every hostname checked (`repository.mjs`, `hosts.mjs`).
- Media validation in the build: format sniffed from bytes, not from the extension; SVG, GIF and animated files refused; pixel limit 4096×4096; metadata stripped by re-encoding.
- Post-publish verification: every media file downloaded from the public host and checked for size and sha256; redirects are an error (`verify.mjs`, `redirect: 'error'`).
- Launcher storage: atomic private writes, 0700 directory, limits on entries and bytes (`recent_servers.go`).
- Partner loader: single worker thread, one request in flight, waiters share the result.

### Gaps (Planned work, not defects in shipped behaviour unless stated)

| ID | Gap | Impact |
| --- | --- | --- |
| G1 | `PartnerServersLoader.parse` returns an empty list on invalid JSON and the empty list replaces the cache (`cache = result`) | A 200 response that is not JSON (for example, an edge page) empties the list for 5 minutes. |
| G2 | Partner failures with no cache cache an empty list for 5 minutes (`lastFetchMs` is set on failure) | A transient outage hides the partner list for up to 5 minutes unless the user forces a refresh. |
| G3 | No ETag or `If-None-Match` on any client | Every refresh downloads the full body. The body is small today (2 KB), so the impact is low. |
| G4 | No hash check on any downloaded media, because no client downloads media | Must be implemented before media is used. |
| G5 | No size limit on catalog media downloads in clients (none exist yet) | Must be implemented before media is used. |
| G6 | Partner `iconUrl` is returned but not validated, and not used | If it is ever used, validate scheme and host first. |
| G7 | The 1.8.9 ping service uses `Executors.newCachedThreadPool` (`ServerPingService`), so there is no bound on concurrent pings. Partner pings are issued in a loop (`requestPartnerPings`). | Many rows or a slow network can open many threads and connections at once. The partner list is capped at 3 by the backend, so the impact is bounded today for partners, not for native servers. |
| G8 | No global bound on concurrent pings in the launcher (`refreshServerIcon` runs one goroutine per join) | Bounded in practice by joins, but not by design. |

---

## 17. Existing Implementation Inventory

| Area | Item | Status |
| --- | --- | --- |
| Catalog | Build from `servers/` | Implemented |
| Catalog | Schema validation at build | Implemented |
| Catalog | Reproducible build (`diff -r` in CI) | Implemented |
| Catalog | Publish to R2 with cache headers | Implemented; ran successfully on `main` |
| Catalog | Post-publish verification | Implemented |
| Catalog | Served at `media.owlclient.dev` | **Verified live** |
| Catalog | Consumed by the launcher | Absent |
| Catalog | Consumed by the game | Absent |
| Catalog | Consumed by the docs site | Absent at runtime (the site has the example JSON built in) |
| Partner API | Endpoint and rotation | Implemented; **verified live**, currently empty |
| Partner API | Game consumer | Implemented (`PartnerServersLoader`) |
| Partner API | Version values accepted | 18 (`partner_servers_validation.go`) |
| Partner API | Launcher consumer | Absent |
| Game | Native server list merge | Implemented |
| Game | Ping per row (vanilla) | Implemented |
| Game | Hide partner rows locally | Implemented |
| Game | Partner `iconUrl` | Absent (not rendered) |
| Game | Catalog client, cache, media | Absent |
| Launcher | Recent servers (joins, favicon, players) | Implemented |
| Launcher | Server List Ping | Implemented |
| Launcher | Server list screen | Absent |
| Launcher | Catalog client, cache, media | Absent |
| Docs site | Server Media documentation pages | Implemented in `website-dev` and **verified live** at `https://owlclient.dev` (HTTP 200, title "Owl Developer", `/docs/server-media/metadata` returns 200) |

---

## 18. Known Limitations

### Limitations of catalog version 1 (documented)

- One identity per hostname. Ports are not represented (`client-integration.md`).
- No SRV record handling in the catalog. The launcher follows SRV when there is no port, but the catalog has no SRV field.
- Bedrock is not modelled.
- IP addresses are not accepted as catalog addresses.
- No IPv6.
- Wildcards are opt-in and limited to three per server.
- Aliases are not inferred.
- Servers with several ports or several game modes behind different ports cannot be represented.

### Divergences and gaps found in this analysis

| ID | Divergence | Where it is |
| --- | --- | --- |
| D1 | **Two discovery sources.** The game lists partner servers from the Owl API. The catalog is built for the same purpose but is consumed by nothing. The repository does not state which one will win. | Sections 1, 14 |
| D2 | **Version vocabularies differ.** Partner API accepts 18 values, including `1.18.2`, `1.19.x`, `1.20.x`, `1.21`, `1.21.1`, `1.21.2`. Catalog schema accepts `1.8.9` and `1.21.11`. | `partner_servers_validation.go`, `metadata.schema.json` |
| D3 | **Ports differ.** Partner `ip` may include `:port` (validated and kept by `normalizeServerAddress`). Catalog addresses cannot include a port. The game's row merge does not strip ports, so the same server can appear twice. | Section 8 |
| D4 | `distribution.md` says `owlclient.dev` "does not resolve today" and lists the DNS and custom-domain steps as pending. Both are out of date: `owlclient.dev` answers HTTP 200 through Cloudflare, and the catalog host is live. | `server-media/docs/distribution.md` |
| D5 | `distribution.md` lists a Cache Rule for `media.owlclient.dev/v1/*`. The catalog and a media file returned `cf-cache-status: DYNAMIC` on the first request and again on a repeated request, so Cloudflare is not caching them at the edge. Whether the rule exists is **Unknown**: the repository does not record it, and it must be checked in the Cloudflare dashboard. | Section 11 |
| D6 | `client-integration.md` describes a lookup and a fallback order that **no client implements**. The document is clearly labelled "planned", but readers should not infer that it exists. | Section 8, 10 |
| D7 | `README.md` says the catalog is "not yet published" under "The published catalog". It is published now. | `server-media/README.md` |
| D8 | The partner API documents `version` values, but `version` in the game comes from `getVersionString()`. The exact string for each build was **not** verified. | Section 5 |
| D9 | The game's partner rows use `-2` for both "pinging" and "no ping data". | Section 9 |

### Limitations of the current implementation

- The catalog has one server. The schema and the consumers have not been exercised with more than one.
- Partner API returns an empty list for every version checked, so the in-game partner path is not exercised with data in the current production state.
- Two Hylex media commits were merged (`4ff85fb` through PR #2). The `version` changed twice during this session.

---

## 19. Proposed Implementation Plan

Planned work, in order. Each step is independent enough to review on its own.

1. **Decide the source of truth.** Choose between the partner API, the catalog, or both. Record the decision in `server-media/docs/client-integration.md`. This is blocking for everything else.
2. **Typed API model.** A Java class set in `owlclient-core` and a Go struct in the launcher, generated or hand-written from `catalog.v1.schema.json`. Unknown fields are ignored. Unknown `apiVersion` is refused.
3. **Local catalog cache.** Persist the last valid document with its `version` and ETag. Startup reads the cache first. Writes are atomic.
4. **Address resolution.** Implement the lookup in section 8. Share one implementation between the launcher and the game, or test both against the same fixture file.
5. **Server list UI.** Launcher first (a new Home or Servers view). In-game second, reusing the existing multiplayer screen merge logic and fixing D3 at the same time.
6. **Media loading.** Bounded cache, hash verification, decode after verification, fallbacks from section 10. Start with `icon` only.
7. **Asynchronous status.** Ping each visible server in a bounded worker pool. Use the explicit `unknown`, `pinging`, `online`, `offline` states from section 9. Fix D9 when the states are introduced.
8. **Fallback and error handling.** Implement the table in section 12. Fix G1 and G2 in the game loader.
9. **Tests.** Section 20.
10. **Version matrix.** Run the list on 1.8.9 and 1.21.11 with the same fixture catalog. Resolve D2 before shipping.
11. **Monitoring.** Count catalog fetch results (200, 304, error by class), invalid documents, and hash failures. Alert when the catalog `generatedAt` is older than the expected publish interval.

Avoid adding a backend or a database for this. The catalog is static and the partner API already serves the dynamic part.

---

## 20. Testing Checklist

### Catalog contract (Server Media repository)

- [ ] `npm run validate`, `npm test`, `npm run build:publish` pass.
- [ ] Reproducibility: a second build diffs clean.
- [ ] Catalog validates against `catalog.v1.schema.json`.
- [ ] `version` matches the sha256 of `{servers, addresses, wildcardDomains}` (verified manually in section 4).
- [ ] `example-server` is absent from the published catalog.

### Consumer tests (to write)

- [ ] Parse the live fixture (saved copy of section 4's response).
- [ ] Reject an unknown `apiVersion`.
- [ ] Ignore unknown top-level and server fields.
- [ ] Address lookup: exact match, uppercase input, trailing dot, port suffix, no match, IP rejected.
- [ ] Wildcard lookup: longest suffix wins; exact beats wildcard.
- [ ] `304` keeps the stored copy; `200` with the same `version` keeps the stored copy.
- [ ] Invalid JSON keeps the stored copy (regression test for G1).
- [ ] HTTP 500 keeps the stored copy and does not cache an empty list (regression test for G2).
- [ ] Media: hash mismatch is rejected; SVG and oversize files are rejected; decode happens after hashing.
- [ ] Ping failure does not remove a server; `unknown` is not rendered as `offline`.
- [ ] No network call on the render thread (static check and a test with a blocked executor).
- [ ] Game: 1.8.9 and 1.21.11 builds both load the partner list and the catalog.

### Manual checks

- [ ] `curl` the catalog and check `apiVersion`, `version`, headers.
- [ ] Block `media.owlclient.dev` in a hosts file and confirm the stored copy is used.
- [ ] Join a server from the game and confirm the launcher stores it under Recent servers.

---

## 21. Troubleshooting

| Symptom | First check | Likely cause |
| --- | --- | --- |
| Game shows no partner servers | `curl 'https://api.owlclient.com.br/partner/public/servers?version=1.21.11'` | The list is empty on the server (current state), or the request failed (check the game log for `[PartnerServers] API offline`). |
| Partner server appears twice | Compare the `ip` with the native address. A port is the usual cause (D3). | Row merge does not strip ports. |
| Catalog returns 200 but a new server is missing | Compare `generatedAt` and `version` with the latest `publish.yml` run | Publish has not run, or the merge is still pending. |
| Media 404 | `curl -I <url>` | The file was not uploaded, or the URL uses an old hash. |
| Media hash mismatch | `shasum -a 256` the downloaded file and compare with `sha256` | The CDN served stale or corrupt bytes. Purge the cache rule and retry. |
| Recent server has no icon | Check `recent-servers.json` for an `icon` field, then ping the address | Server did not answer SLP, or its favicon is not a PNG of at most 64 KiB. |
| Launcher shows a server as offline while it works | Ping from another machine | Local firewall, or the server answers only on a non-default port. |
| `403` from the catalog | Check the User-Agent | Edge bot rules block `Java/*` agents (see `client-integration.md`). |

Useful commands:

```bash
# Catalog and headers
curl -sS -D - -o /dev/null https://media.owlclient.dev/v1/servers.json | grep -iE '^(HTTP|cache-control|etag|content-type|cf-cache-status)'

# Partner list for both checked versions
for v in 1.8.9 1.21.11; do curl -sS "https://api.owlclient.com.br/partner/public/servers?version=$v"; echo; done

# Server Media: build and check locally
cd server-media && npm ci && npm run check && npm run build:publish
```

---

## 22. References and Source Files

Paths are relative to `~/Development/projects/owlclient`.

### Server Media (`server-media/`)

- `README.md`, `docs/client-integration.md`, `docs/distribution.md`, `docs/api-versioning.md`, `docs/metadata.md`, `docs/media-specifications.md`, `docs/validation.md`, `docs/server-ids.md`, `docs/maintainers.md`
- `schemas/metadata.schema.json`, `schemas/catalog.v1.schema.json`, `schemas/retired-ids.schema.json`
- `scripts/build.mjs`, `scripts/validate.mjs`, `scripts/verify-published.mjs`
- `scripts/lib/catalog.mjs`, `scripts/lib/constants.mjs`, `scripts/lib/hosts.mjs`, `scripts/lib/repository.mjs`, `scripts/lib/media.mjs`, `scripts/lib/verify.mjs`, `scripts/lib/schema.mjs`
- `.github/workflows/validate.yml`, `.github/workflows/publish.yml`
- `servers/hylex/` (published entry), `servers/example-server/` (excluded from publication)

### Game (`version/`)

- `modules/owlclient-core/src/main/java/br/com/owlclient/network/PartnerServersLoader.java`
- `modules/owlclient-core/src/main/java/br/com/owlclient/network/PartnerServerDTO.java`
- `modules/owlclient-core/src/main/java/br/com/owlclient/network/DismissedPartnerServers.java`
- `modules/owlclient-core/src/main/java/br/com/owlclient/screens/outgame/OwlMultiplayerScreen.java`
- `modules/owlclient-core/src/main/java/br/com/owlclient/screens/outgame/ServerPingTracker.java`
- `modules/owlclient-core/src/main/java/br/com/owlclient/screens/outgame/OwlMultiplayerFormScreen.java`
- `modules/owlclient-core/src/main/java/br/com/owlclient/utils/OwlNetworkClient.java`
- `modules/owlclient-core/src/main/java/br/com/owlclient/OwlClient.java` (API origin)
- `modules/owlclient-platform-api/src/main/java/br/com/owlclient/platform/api/ui/OwlMultiplayerActions.java`
- `modules/owlclient-mc-1.8.9/src/main/java/br/com/owlclient/backend189/Minecraft189MultiplayerActions.java`
- `modules/owlclient-mc-1.21.11/src/main/java/br/com/owlclient/platform/mc12111/Minecraft12111MultiplayerActions.java`
- `modules/engine-1.8.9/src/main/java/br/com/owlclient/loader/transformer/impl/ServerListTransformer.java`
- `modules/engine-1.8.9/src/main/java/br/com/owlclient/loader/transformer/impl/OldServerPingerTransformer.java`
- `modules/owlclient-bootstrap/src/main/java/br/com/owlclient/bootstrap/LaunchBrokerClient.java` (posts `/v1/servers/joined`)

### Launcher (`launcher/`)

- `internal/serverping/serverping.go` (Server List Ping, address parsing)
- `internal/app/recent_servers.go` (recent servers, favicon refresh)
- `internal/app/owl_session.go` (`/players/online`, not verified)
- `internal/broker/server.go`, `internal/broker/protocol.go` (`/v1/servers/joined`)
- `internal/netpolicy/origin.go` (`ProductionAPIOrigin`)
- `frontend/src/home/RecentServers.tsx`, `frontend/src/hooks/useRecentServers.ts`, `frontend/src/pages/Launcher.tsx`, `frontend/src/platform/api.ts`

### Backend (`website/server/`)

- `internal/http/router.go` (route `/partner/public/servers`, around line 512)
- `internal/http/handlers/partner_creator.go` (`GetPublicServers`)
- `internal/http/handlers/partner_servers_validation.go` (`allowedMinecraftVersions`, `rotatePartnerServers`, `normalizeServerAddress`)
- `internal/http/middleware/auth.go` (public routes under `/partner/public`)

### Live endpoints checked (2026-10-24)

- `https://media.owlclient.dev/v1/servers.json`
- `https://media.owlclient.dev/servers/hylex/logo.8c89ece6bb204320.png`
- `https://api.owlclient.com.br/partner/public/servers?version=1.21.11`
- `https://api.owlclient.com.br/partner/public/servers?version=1.8.9`
