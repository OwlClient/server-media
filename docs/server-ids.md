# Server ids

The id is the server's stable identity. Its URLs, its directory name, and the catalog keys all depend on
it, so it must not change when the display name does.

## Rules

- 2 to 32 characters.
- Lowercase ASCII letters, digits, and single hyphens between them: `^[a-z0-9]+(?:-[a-z0-9]+)*$`.
- Equal to the name of the server's directory under `servers/`.
- Derived once, from the network's name at the time of listing, and then fixed.

Good: `hypixel`, `minemen-club`, `example-server`. Not allowed: `My Server`, `-start`, `end-`, `a--b`, `../x`,
`Upper`.

Dots, slashes, and uppercase are rejected because the id becomes a path segment and a URL segment.
The validator checks the id before it uses it for anything else.

## Renaming a server

If a server changes its display name, edit `name` in `metadata.json` and keep the id. Its URLs keep
working.

If a server changes its network identity (a new brand and a new id), the old id is retired and the new
server is added under a new id. Do not reuse the old directory for the new network.

## Retirement

A retired id can never be used again, by any server, even after its directory is deleted.
`retired-ids.json` records every retired id with the date and the reason:

```json
{
  "schemaVersion": 1,
  "retired": [
    { "id": "old-network", "retiredOn": "2026-10-23", "reason": "Network closed; id kept so URLs never point to another server." }
  ]
}
```

Retiring a server means: delete its directory, add its id to `retired-ids.json`, and open a pull request.
The validator then refuses any future directory with that id. Clients that cached the old id will see it
disappear from the catalog, which is the intended behavior.
