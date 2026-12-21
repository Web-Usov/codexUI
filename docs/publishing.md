# Releases and package provenance

## Current delivery path

The maintained source is [Web-Usov/codexUI](https://github.com/Web-Usov/codexUI). Build a reviewed commit using [Getting started](getting-started.md). A source checkout and its generated `dist/` + `dist-cli/` are the current delivery path for this continuation.

`package.json` retains the inherited name `@brutalstrikedevs/codexapp` and the `codexapp`/`codexui` binaries for compatibility. This does not establish that the current maintainers can publish to that npm scope. Do not publish to an inherited namespace without the publisher's authorization. Source version, GitHub release and npm dist-tag are separate facts.

At the documentation audit on **20 December 2026**, this repository declared **0.1.92**, but npm `@brutalstrikedevs/codexapp@latest` was **0.1.91**, with gitHead `4471750828acd26c73a8c95a0a733e9643609959` from the preserved upstream history. Unscoped `codexapp@latest` was **0.1.90**. These are dated observations, not permanent promises about the registry. Neither name is the advertised installation route for our current source changes.

Recheck public package metadata without installing/running it:

```bash
npm view @brutalstrikedevs/codexapp version gitHead repository.url dist-tags --json
npm view codexapp version gitHead repository.url dist-tags --json
```

Compare the exact package version/gitHead with the intended source. A matching version string or GitHub tag alone does not establish matching contents.

## Prepare a source release

1. Start from the reviewed clean branch; follow AGENTS.md for live Git/PR state checks and merge authorization.
2. Confirm target SHA, source version, changelog information in Git/PR descriptions and whether a previous release already uses that version. Do not create a second release with different contents under an existing version/tag.
3. Run unit tests, production build and the public CLI module-loading smoke from [Development](development.md). Run feature-specific acceptance for behavioral changes.
4. Build a reviewable package artifact if needed:

   ```bash
   pnpm pack --pack-destination /tmp
   ```

5. Inspect the tarball contents: frontend `dist/`, CLI `dist-cli/` and required scripts must be present. Record the artifact checksum and source SHA. Packaging is not publication.
6. Create/publish a GitHub release only within the authorized release scope. Record the source commit and artifact identity; do not label it an npm release unless registry verification succeeds.

## If npm distribution is introduced

First agree on a publisher-controlled package name/scope, update metadata/docs/badges, and configure an authorized publication mechanism. Keep tokens out of Git, shell arguments, screenshots and logs; use the publisher's supported secret-management or trusted-publication setup. This repository does not require another maintainer's personal password database, filesystem paths or account.

Before publication, confirm package ownership and version availability, build/pack the exact reviewed source, and obtain the release authorization required by the task. After successful publication, verify registry version, repository URL, gitHead where provided and tarball contents. Treat registry propagation delays separately from publication failure; do not republish the same accepted version.

For published `npx` acceptance, follow AGENTS.md: validate the actual published `@latest` on the Oracle A1 host unless explicitly directed elsewhere. Do not run that validation against the inherited upstream `@latest` and claim our source was tested. Do not publish as a side effect of a documentation update.

See [Compatibility](compatibility.md) and [Data and operations](operations.md) for runtime/deployment validation.
