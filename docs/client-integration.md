# Client integration (planned)

This page describes the contract that the Owl Client will use. **None of it is implemented in the client
yet.** It is written now so that the catalog's shape is chosen for the way it will be read.

## Lookup

The client has an address the player typed or the server list recorded. It resolves it as follows:

1. Normalize: trim, lowercase, remove a trailing dot, remove a `:port` suffix.
2. Look up the result in `addresses`. If found, return that server.
3. Otherwise, among `wildcardDomains`, pick the entry with the longest matching suffix. A domain matches
   when the hostname equals it or ends with `.` + domain.
4. Otherwise, there is no server media for this address.

Exact addresses always win over wildcards.

### Known limits of version 1

- **Ports are ignored.** A hostname identifies one server, even if its network listens on several ports.
  The catalog cannot describe a different server per port, and the validator rejects any address that
  contains a port.
- **SRV records are not followed.** A server reached through a Minecraft SRV record is matched by the
  hostname the player typed, not by the SRV target.
- **Bedrock is out of scope.** Bedrock addresses and ports are not modeled.
- **IP addresses are not matched.** A server that changes IP keeps its id and its hostnames; the IP is not
  a key.
- **Proxies and networks.** A network with several front-end hostnames lists each one in `addresses`.
  Aliases are not inferred.

## Fallback order

The media resolution order for a server is:

| Situation | Result |
| --- | --- |
| The server has a media file in the catalog and the download works | Use it. |
| The server has no media entry for that kind | Use the Owl default for that kind. |
| The download fails and a cached copy with the same `sha256` exists | Use the cached copy. |
| The download fails and no cached copy exists | Use the local fallback bundled with the client. |

The hash check is what makes the cache safe: a cached file is used only when its `sha256` equals the one in the
current catalog entry.

## Fetching

- Store the catalog locally with its `version`. Send `If-None-Match` on the next request. Only replace the
  stored copy when `version` changed.
- Store media by its `sha256`. A media URL with a given hash never changes, so it never needs revalidation.
- Send a descriptive `User-Agent`. Cloudflare's bot management on Owl's domains blocks the default
  `Java/*` user agent of the JVM, and a blocked request looks like a network failure.
- Never download every banner on startup. Fetch media when a server is shown, and keep the cache bounded.

## Parsing

- Ignore unknown fields and unknown enum values.
- Treat a missing `media` object, or a missing kind, as "no custom media". It is not an error.
- Check `apiVersion` before reading anything else. Refuse versions the client does not know.
