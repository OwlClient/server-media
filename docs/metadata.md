# Server metadata

Every server is one directory, `servers/<id>/`, with a `metadata.json`. The formal contract is
[`schemas/metadata.schema.json`](../schemas/metadata.schema.json). The validator enforces that
schema and the rules it cannot express, listed at the end of this page.

## Example

```json
{
  "schemaVersion": 1,
  "id": "example-server",
  "name": "Example Server",
  "description": "Fictional network used to document and test the Owl server media format. It is not a real server.",
  "addresses": ["play.example.net", "mc.example.net"],
  "primaryAddress": "play.example.net",
  "minecraftVersions": ["1.8.9", "1.21.11"],
  "gameTypes": ["PvP", "Survival"],
  "primaryColor": "#2E6CF0",
  "website": "https://example.net",
  "socials": {
    "discord": "https://discord.gg/example-server"
  }
}
```

## Fields

| Field | Required | Type | Rules |
| --- | --- | --- | --- |
| `schemaVersion` | yes | integer | Must be `1`. |
| `id` | yes | string | See [server ids](server-ids.md). Must equal the directory name. |
| `name` | yes | string | 1 to 48 characters. No leading or trailing whitespace, no control characters. |
| `description` | yes | string | 10 to 280 characters, one paragraph. |
| `addresses` | yes | string[] | 1 to 5 unique hostnames. See [hostnames](#hostnames). |
| `primaryAddress` | yes | string | Hostname, must be one of `addresses`. |
| `wildcardDomains` | no | string[] | Up to 3 hostnames. Every subdomain of each one belongs to this server. See [wildcards](#wildcards). |
| `minecraftVersions` | yes | string[] | 1 or 2 unique values from `1.8.9`, `1.21.11`. |
| `gameTypes` | yes | string[] | 1 to 5 unique values from the vocabulary below. |
| `primaryColor` | yes | string | `#RRGGBB`. Stored uppercase in the catalog. |
| `website` | no | string | HTTPS URL, at most 200 characters. |
| `socials` | no | object | At least one of `discord`, `x`, `youtube`, `tiktok`, `instagram`, each matching a strict pattern. |

**Game types:** `PvP`, `PvE`, `Survival`, `Skyblock`, `Factions`, `Minigames`, `Prison`, `Creative`,
`Roleplay`, `Lobby`, `Other`. The list is closed on purpose: a new value is a schema change.

**Minecraft versions:** the list is closed to the versions the Owl Client supports. A new version is
added through a pull request that changes the schema.

**Social links:** `discord` must be a `discord.gg` or `discord.com/invite` link; `x` and `twitter.com`
profiles are accepted under the `x` key; `youtube` accepts `@handle` or `channel/` links; `tiktok` and
`instagram` accept profile links. Any other host is rejected.

## Unknown fields

Unknown fields are rejected, not ignored. This keeps the data clean and prevents private data (for
example, an owner's email) from entering the public repository by accident.

## Hostnames

A hostname must:

- be lowercase ASCII, with at least two labels (`play.example.net`);
- have no scheme, path, port, whitespace, or trailing dot;
- not be an IP address (IPv4 or IPv6);
- not end in a reserved local or test suffix: `.local`, `.localhost`, `.internal`, `.test`, `.invalid`, `.arpa`;
- use punycode (`xn--`) for non-ASCII names.

Default Minecraft port (25565) is implied. A server that uses another port cannot be represented in
version 1; this is a documented limitation, not an oversight.

## Wildcards

`wildcardDomains` is opt-in. A wildcard `example.net` means any hostname equal to `example.net` or
ending in `.example.net` belongs to the server. Use it only when the network really answers on all of
them. The validator rejects a wildcard that overlaps another server's wildcard, or that would capture
another server's exact address.

Exact addresses always win over wildcards in the client lookup (see [client integration](client-integration.md)).

## What the validator checks beyond the schema

- The directory name is a valid id and equals `metadata.id`.
- The id has not been retired (see [server ids](server-ids.md)).
- `primaryAddress` is listed in `addresses`.
- Each address belongs to at most one server, on both sides of the conflict.
- Wildcards do not overlap each other and do not capture another server's address.
- Hostnames do not end in a reserved suffix.
- The file is at most 16 KiB, and is valid UTF-8 JSON without a byte-order mark.

Run `npm run validate` to see every problem at once, with the file and field that caused it.
