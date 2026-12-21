# Entity: CodexUI

CodexUI is the maintained Web-Usov/codexUI continuation of friuns2/codexUI, originally based on Pavel Voronin's codex-web-local. This page's historical filename is preserved for inbound links. CLI aliases, package name and codex-web-local storage prefixes remain compatibility identifiers.

## Runtime and state

Vue/Vite/TypeScript frontend; Express production and Vite development bridge; ESM CLI in dist-cli. The bridge manages Codex JSON-RPC, backend queues, PTYs, providers and Telegram. Technical workers use separate ephemeral threads. Optional Realtime voice uses WebRTC.

State spans browser preferences/drafts/version links, app files in CODEX_HOME, Codex-owned history/indexes/SQLite and temporary media. Source builds are the maintained delivery path; inherited npm tags do not establish our release contents. See [operations](../../../docs/operations.md) and [provenance](../../../docs/publishing.md).

## Engineering

Follow AGENTS.md and prefer the existing GitHub PR merge path with exact-head checks and user authorization. A local merge alone does not establish a GitHub merge. Manual scenarios are indexed by tests.md; recorded fixture tests do not imply real external acceptance.

## Sources

- [Maintained contracts](../../raw/projects/maintained-codexui-contracts.md).
- [Historical project snapshot](../../raw/projects/codex-web-local.md).
- [Original terminal material](../../raw/features/integrated-terminal.md).

See the [index](../index.md) for topic pages.
