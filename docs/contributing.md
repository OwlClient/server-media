# Contributing a server

This guide is for server owners and for anyone who submits changes to a server's data or media.

## Before you start

- You need a GitHub account, Git, and Node.js 22 (the version in `.nvmrc`).
- You must own the server, or have its owner's permission to submit its information and images.
  See [licensing](licensing.md).
- Read the [metadata](metadata.md) and [media specifications](media-specifications.md) pages. The
  validator enforces both, and it is faster to meet them before you open a pull request.

## Steps

1. **Fork** `OwlClient/server-media` and clone your fork.
2. **Create a branch** named after the server, for example `add/example-server`.
3. **Pick an id** that follows [server ids](server-ids.md). It is permanent, so choose it carefully.
4. **Create the directory** `servers/<id>/`.
5. **Write `metadata.json`** using the example in [metadata](metadata.md). Keep `schemaVersion` at `1`.
6. **Add the media** you have. All images are optional. Use the exact file names from
   [media specifications](media-specifications.md).
7. **Validate locally:**

   ```bash
   npm ci
   npm run validate
   ```

   Fix every problem it reports. A passing run prints `Server media validation passed`.
8. **Commit** with a clear message, for example `feat(servers): add <id>`.
9. **Open a pull request** against `main`. Fill in the template. It asks for the server name, address,
   website, Discord and owner, and for the confirmations.
10. **CI runs.** The `Validate` workflow repeats the local checks, and checks that the build is reproducible.
    If it fails, the annotations on your pull request show the file and the field.
11. **Review.** A maintainer checks the content and the rights statements. Reviews are not legal advice.
12. **Merge.** When the branch is merged into `main`, the publish workflow uploads the catalog. It
    typically reaches the public host within a few minutes; clients refresh the catalog within five.

## Updating a server

Change the files in `servers/<id>/`, validate, and open a pull request in the same way. If you change the
display name, keep the id. Do not change the id: it is the server's permanent identity.

## Removing a server

Open a pull request that deletes `servers/<id>/` and adds the id to `retired-ids.json`, with a reason. The
id can never be used again. See [server ids](server-ids.md#retirement).

## Things that will be rejected

- Images that are not PNG, JPEG or WebP, including SVG, GIF and animated files.
- Images whose extension does not match their content, or whose size is wrong.
- Metadata with unknown fields, ports in addresses, IP addresses, or non-HTTPS links.
- Two servers that claim the same address.
- A pull request that changes files outside `servers/<id>/` unless it is a tooling change with a maintainer.
- Content that is offensive, that impersonates another network, or that uses a trademark to suggest an
  endorsement that does not exist.
