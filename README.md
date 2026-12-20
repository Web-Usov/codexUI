# CodexUI

CodexUI is a browser interface for Codex app-server with a linked Telegram client. Keep conversations and tools on your workstation or server, and use them from a desktop or mobile browser.

This repository, **[Web-Usov/codexUI](https://github.com/Web-Usov/codexUI)**, is the maintained continuation of `friuns2/codexUI`, which was based on Pavel Voronin's `pavel-voronin/codex-web-local`. The immediate upstream was unavailable when checked on 20 December 2026; its last locally preserved main commit is `0bc800e`. Original authorship and the [MIT license](LICENSE) are retained.

## Run this continuation

Use a source build to get the changes maintained here. The inherited npm names `@brutalstrikedevs/codexapp` and `codexapp` are not the distribution channel for this continuation; their `@latest` must not be assumed to contain this repository's changes. See [release and package provenance](docs/publishing.md).

Use Node.js 22 and pnpm 10 for the build environment used by CI. Have Git and the Codex CLI available:

```bash
git clone https://github.com/Web-Usov/codexUI.git
cd codexUI
corepack enable
corepack prepare pnpm@10 --activate
pnpm install --no-frozen-lockfile
pnpm run build
node dist-cli/index.js --no-tunnel --no-open
```

Open the URL printed by the CLI, normally `http://localhost:5900`. If that port is occupied, the CLI tries another and prints the actual address. It binds to `0.0.0.0`; access from another device uses the host's address and network configuration. A generated password is saved to `$CODEX_HOME/codexui-password` (normally `~/.codex/codexui-password`); startup prints its path, not its contents. Direct localhost and trusted Tailscale connections have their own authentication handling.

Use `codex login` or the account settings when you need ChatGPT-backed Codex features. Startup does not force an interactive login. For private HTTPS access from a phone, see [Getting started](docs/getting-started.md). Base package metadata still declares Node 18+, while optional features have additional requirements; see [Compatibility](docs/compatibility.md).

## What is available

| Area | Behavior |
| --- | --- |
| Chat | Streaming replies, Markdown, file/image attachments, local dates and times, plan mode, stop, and an integrated terminal. |
| Queue and recovery | Server-persisted queues, drag reorder, Steer/Queue choices, and manual recovery of unconfirmed submissions after navigation or reload. |
| Message versions | Edit a completed prompt into a new conversation version without changing the source history or automatically reverting files. |
| Models | Per-thread model and Thinking selection, model-advertised effort levels, provider-scoped technical models, and automatic chat names. |
| Providers | Codex, OpenCode Zen, OpenRouter, and custom OpenAI-compatible endpoints; custom JSON request overrides and stable upstream thread session IDs. |
| Background work | Opt-in browser notifications for successful replies and requests needing your attention, plus a subagent activity panel with child-chat links. |
| Projects | Shared project selection/creation in WebUI and Telegram, worktrees, project ZIP export/import including matching Codex chat history. |
| Telegram | Linked conversations, progress, documents/photos, voice-note transcription, interactive questions, rich replies/history, image previews, and optional short spoken summaries. |
| Interface | English, Simplified Chinese and Russian; light/dark/system appearance and mobile layouts. |
| Integrations | Skills, plugins, apps, MCP configuration surfaces, and thread/project automations. |

Our continuation adds Russian localization, browser notifications, subagent visualization, model-aware Thinking, queue/draft reliability, message versions, semantic names, terminal improvements, custom-provider compatibility, and the expanded Telegram workflows. Other capabilities in the table are inherited and maintained here. These are implementation capabilities, not a claim that every provider or platform has passed live acceptance.

## Guides

- [Getting started](docs/getting-started.md): source builds, CLI flags, accounts, remote access and troubleshooting.
- [Chat, queue and message versions](docs/chat.md): sending, restoring drafts, files, terminals and subagents.
- [Models and providers](docs/models-and-providers.md): Thinking, technical requests, custom endpoints and provider limits.
- [Telegram](docs/telegram.md): setup, destination/project choice, progress, attachments, questions and voice.
- [Interface preferences](docs/interface.md): language, appearance and browser notifications.
- [Compatibility](docs/compatibility.md): runtime, Codex protocol and optional dependencies.
- [Data and operations](docs/operations.md): persisted state, backups, updates and restart behavior.
- [Development](docs/development.md) and [publishing](docs/publishing.md).

## Screenshots

These images show the current UI with synthetic documentation data, not private conversations or evidence of live model/Telegram delivery. See [screenshot reproduction](docs/screenshots/README.md).

| Desktop · light | Desktop · dark |
| --- | --- |
| ![CodexUI chat in light mode](docs/screenshots/chat.png) | ![CodexUI chat in dark mode](docs/screenshots/chat-dark.png) |

| Mobile chat | Skills |
| --- | --- |
| ![CodexUI mobile chat](docs/screenshots/chat-mobile.png) | ![CodexUI skills](docs/screenshots/skills-hub.png) |

## Development and architecture

The Vue 3/TypeScript frontend calls a Node bridge over HTTP JSON-RPC and receives WebSocket notifications, with SSE fallback. The bridge manages a `codex app-server` child process, provider adapters, queue processing, PTYs and Telegram. Production uses Express; development uses Vite middleware.

Read [PROJECT_SPEC.md](PROJECT_SPEC.md) for the current architecture and [ProxySpec.md](ProxySpec.md) for provider translation. [AGENTS.md](AGENTS.md) defines contribution rules. [tests.md](tests.md) indexes manual scenarios; `pnpm run test:unit` and `pnpm run build` are the CI checks. The [Wiki index](llm-wiki/wiki/index.md) links source-backed implementation notes.

## Contributing and provenance

Use branches and pull requests in [Web-Usov/codexUI](https://github.com/Web-Usov/codexUI). Include the commit, environment, exact reproduction and verification scope in bug reports. Follow [Development](docs/development.md) before changing provider/runtime or UI behavior.

`codexapp` and `codexui` remain CLI aliases, and the package keeps its inherited name for compatibility. Existing `codex-web-local.*` storage keys and cookies also remain valid; project branding does not migrate or erase your state.

Original work: Pavel Voronin and Igor Levochkin. This continuation preserves their credit and is distributed under the [MIT license](LICENSE). The Android/AnyClaw material is a [legacy companion](docs/legacy/README.md), separate from this application's current documentation.
