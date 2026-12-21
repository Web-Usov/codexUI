# Compatibility

Requirements depend on the feature. Package engine declarations, code-generation snapshots and a successful live test are different evidence.

| Area | Requirement / scope |
| --- | --- |
| Source build | Node.js 22 and pnpm 10 match `.github/workflows/ci.yml`. Git is needed to obtain the source. |
| Base CLI package | `engines.node` remains `>=18` and tsup targets Node 18. This inherited declaration is not a new verification of every feature on Node 18. Prefer the CI build environment. |
| Codex runtime | `codex` in PATH or `CODEXUI_CODEX_COMMAND`; valid credentials for the selected provider. Existing protocol capabilities vary by CLI version. |
| Message versions | Experimental `thread/fork.beforeTurnId`; unsupported history boundaries must fail rather than submit to the wrong fork. |
| Terminal | Optional `node-pty`, with `@lydell/node-pty` prebuilt fallback; installation/platform support must be available. The rest of the interface can run without a PTY. |
| Browser dictation | Microphone access, supported recording APIs, secure context (HTTPS/localhost), signed-in Codex account and outbound dictation access. |
| Notifications | Supported browser, HTTPS/localhost, permission and an open app client. Production service worker coordinates tabs/clicks. Sound follows browser/OS rules. |
| Telegram base bridge | Bot token, allowed user IDs, connectivity to Telegram and a supported chat provider. |
| Telegram incoming voice | Native Codex account authorization for dictation; ordinary audio documents remain file attachments. |
| Telegram voice replies | Node 22+, optional `werift` 0.29.4, signed-in ChatGPT/Codex account, Realtime v3/WebRTC and outbound media connectivity. The feature work documents Codex CLI 0.177.3. |
| Fixed Telegram speaker | For the documented CLI version, account voice must already be Spruce (`orbit`). Every new call requires acknowledgement; otherwise the text reply remains without audio. |
| Remote/mobile browser | Network reachability; secure HTTPS for microphone/notifications. Platform restrictions remain browser-dependent. |

## Codex protocol snapshots

The checked-in [app-server schemas and reference](../documentation/APP_SERVER_DOCUMENTATION.md) identify their generator as Codex CLI **0.147.0**, refreshed on **11 August 2026**, including experimental methods. They provide TypeScript DTOs and protocol documentation, not a declaration that all later CLI contracts are identical. Newer features also have runtime compatibility handling and tests in this repository.

Do not infer a supported minimum CLI version for every feature from the codegen version. When diagnosing an incompatibility, record `codex --version`, the exact repository commit, feature and failing RPC. Refresh generated JSON and TypeScript schemas together in a dedicated compatibility change; do not hand-edit them to make a document look current.

## Validation scope

CI checks unit tests and the production build on Linux/Node 22. Manual scenario documents describe actions to perform; their existence is not a PASS report. Fixture Telegram/model tests and a real app-server test do not independently establish real-phone delivery. Windows, Termux, mobile Safari and the inherited Android companion need their own environment-specific acceptance. Documentation screenshots use synthetic data in the real current frontend.

See [tests.md](../tests.md), [Development](development.md), [Telegram](telegram.md) and [Data and operations](operations.md).
