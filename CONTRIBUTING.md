# Contributing

Thank you for helping keep the Owl server list accurate. The full guide is in
[docs/contributing.md](docs/contributing.md).

Short version:

1. Fork the repository and create `servers/<id>/` with a `metadata.json`.
2. Add the media you have, using the names in [docs/media-specifications.md](docs/media-specifications.md).
3. Run `npm ci && npm run validate`.
4. Open a pull request and complete the template.

Changes to the tooling, schemas or workflows are welcome too. Read [docs/maintainers.md](docs/maintainers.md)
first, because schema changes have compatibility rules.
