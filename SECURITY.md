# Security policy

## Reporting a vulnerability

Do not open a public issue for a security problem. Report it privately through GitHub's private
vulnerability reporting for this repository (Security tab, "Report a vulnerability"). If that option is not
available, contact the maintainers of the OwlClient organization privately.

Include the affected file or workflow, the steps to reproduce, and the impact you expect.

## Scope

In scope: the validator and build scripts, the JSON Schemas, the GitHub workflows, and anything that lets
a pull request run code, read secrets, or publish content without review.

Out of scope: the content of individual server listings. Report a wrong or abusive listing through the
repository's issue tracker or by the removal process in [docs/licensing.md](docs/licensing.md).

## Design notes

- Pull request workflows run with `contents: read` and receive no secrets. They use `pull_request`, never
  `pull_request_target`.
- Publishing runs only on `main`, inside the `media-production` environment, after the same validation.
- Third-party actions are pinned to commit SHAs.
