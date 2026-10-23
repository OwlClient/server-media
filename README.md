# Owl Server Media

The source of truth for the server data and media that the Owl Client shows: names, addresses, and images
for Minecraft servers.

Each server is a directory with a `metadata.json` and, optionally, images. A pull request adds or changes
a server. Validation runs on every change. When a change is merged, a catalog is built and published to a
public CDN, where the Owl Client reads it.

```text
servers/<id>/           one directory per server
  metadata.json         required; checked against schemas/metadata.schema.json
  icon.png              optional; 64x64 PNG
  logo.png | logo.webp  optional; square
  background.*         optional; 16:9
  banner.*              optional; 4:1
schemas/                JSON Schemas: metadata, catalog and retired ids
scripts/                validation, build and publish checks
test/                   tests for every rule
docs/                   documentation
```

## Commands

Requires Node.js 22 (see `.nvmrc`).

```bash
npm ci                 # install dependencies
npm run validate       # check every server; exit code 1 on any problem
npm run build          # build the catalog into dist/ (local media, includes the example)
npm run build:publish  # build what would be published (without the example)
npm test               # run the tests
npm run check          # lint, typecheck, test, validate and build
```

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), then [docs/contributing.md](docs/contributing.md). Run
`npm run validate` before you open a pull request.

## Documentation

All of the documentation is in [`docs/`](docs/README.md). The public version for players and developers is
planned for [owlclient.dev](https://owlclient.dev). That site is not yet published.

## The published catalog

The catalog is served at `https://media.owlclient.dev/v1/servers.json` once the manual configuration in
[docs/distribution.md](docs/distribution.md) is complete. Until then, it is not published.

## Licence

- Code, schemas and tests: [MIT](LICENSE).
- Documentation: [CC BY 4.0](LICENSE-CONTENT.md).
- Server metadata and images belong to their owners and are submitted under the terms in
  [docs/licensing.md](docs/licensing.md).

## Contact

Security reports: see [SECURITY.md](SECURITY.md). Other questions: open an issue in this repository.
