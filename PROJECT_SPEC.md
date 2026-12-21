# CodexUI project specification

## Scope and identity

[Web-Usov/codexUI](https://github.com/Web-Usov/codexUI) maintains the continuation of `friuns2/codexUI`, originally based on `pavel-voronin/codex-web-local`. The product name is CodexUI; the inherited package name and `codexapp`/`codexui` CLI aliases remain for compatibility. Storage names containing `codex-web-local` also remain intentional compatibility identifiers. See [README](README.md) for user-facing capabilities and [publishing](docs/publishing.md) for distribution provenance.

This describes the implementation, not a protocol wishlist or a platform-wide acceptance report. The generated Codex protocol snapshot and optional feature requirements are identified in [Compatibility](docs/compatibility.md).

## Architecture

```text
Browser (Vue SPA)
  components → useDesktopState → codexGateway → codexRpcClient
    │ HTTP JSON-RPC / app endpoints       ↑ WebSocket; SSE fallback
    ▼                                     │
Node bridge (Express production / Vite middleware development)
  ├─ AppServerProcess ←→ codex app-server (newline-delimited JSON-RPC)
  ├─ BackendQueueProcessor + shared persisted workspace/queue state
  ├─ provider wrappers → Responses / Chat Completions upstreams
  ├─ TerminalManager → PTY per chat/tab
  ├─ TelegramThreadBridge ←→ Telegram Bot API
  └─ technical workers → ephemeral naming/voice-summary threads
                       → optional Realtime/WebRTC voice output
```

The main Codex child is initialized on demand. A shared bridge singleton survives Vite middleware recreation/HMR; initialization and selected reads use shared promises/caches to avoid duplicate work. Technical tasks use separate workers so naming/voice work does not enter the user's conversation. Each optional voice recording ends its own Realtime call.

### Responsibility map

| Module | Responsibility |
| --- | --- |
| `src/main.ts`, `src/App.vue`, `src/router/index.ts` | App bootstrap, shared shell/settings, hash routes and navigation. |
| `src/composables/useDesktopState.ts` | Thread list/detail state, selection, model/effort context, optimistic/live state, queue UI, event reconciliation and pending requests. |
| `src/api/codexGateway.ts`, `codexRpcClient.ts` | Feature API calls, HTTP envelopes, errors, WebSocket reconnect and SSE fallback. |
| `src/api/normalizers/v2.ts`, `subagents.ts` | Protocol payloads → UI messages/threads and reported subagent activity. |
| `src/components/content/ThreadConversation.vue` | Markdown/message rendering, bounded render caches, timestamps, file actions and visible history. |
| `ThreadComposer.vue`, `composerRecovery.ts`, `MessageEditor.vue`, `MessageVersions.vue` | Drafts, attachments, submission recovery and edited prompt versions. |
| `src/server/codexAppServerBridge.ts`, `jsonRpcLineReader.ts` | HTTP endpoints, main app-server process, event capture, queue drain, history recovery and line framing. |
| `unifiedResponsesProxy.ts`, provider wrappers, `chatResponsesStream.ts` | Provider-specific routing, protocol translation and stream handling. |
| `workspaceProjects.ts`, `src/server/workspaceProjects.ts` | Shared local project enumeration, creation and registration for both clients. |
| `telegramThreadBridge.ts`, `telegramThreadChoice.ts` | Bot polling/authorization, chat bindings, pending destinations, commands and turn delivery. |
| `telegramMedia.ts`, `telegramOutgoingImages.ts`, `telegramRichMessage.ts` | Bounded downloads, uploaded images and rich replies/history. |
| `asyncQuestions.ts`, `telegramQuestions.ts`, `AsyncQuestionForm.vue` | Shared asynchronous questions, first accepted completion, expiring controls and answer receipts. |
| `technicalTasks.ts`, `codexVoice.ts`, `telegramVoice.ts` | Per-provider technical models, background titles, bounded serialized voice rendering/delivery. |
| `terminalManager.ts`, `ThreadTerminalPanel.vue` | Native/prebuilt PTY selection, tabs, resize/input, rolling output and terminal UI. |
| `useThreadNotifications.ts`, `public/sw.js` | Opt-in notifications, multi-tab coordination, click routing and focus suppression. |
| `accountRoutes.ts`, `skillsRoutes.ts`, `freeMode.ts` | Account/auth and provider state; skills/integration routes. |
| `src/cli/index.ts`, `httpServer.ts`, `authMiddleware.ts` | Production CLI/server, static assets, password/cookie and trusted-connection handling. |

Vue 3, Vue Router 4, TypeScript, Vite 6 and Tailwind 4 power the frontend; Express 5, ws and Commander run the host; tsup bundles an ESM CLI. The terminal and Realtime libraries are optional. Exact dependency ranges remain in [package.json](package.json).

## Implemented product surfaces

- Project/sidebar/new-chat navigation, saved roots/order/labels, worktrees, project ZIP portability.
- Streaming chat, images/files, Markdown, local timestamps, plan mode, stop, context/model/Thinking controls.
- Server-persisted queued turns and browser-local recovery of unacknowledged sends.
- Editing completed prompts into forked versions, preserving source history and leaving file changes separate.
- Reported subagent activity and child-chat navigation; per-chat terminal with multiple tabs and quick commands.
- Provider/account settings, technical-model preferences, semantic titles, skills/plugins/apps/MCP surfaces and automation management.
- English/Simplified Chinese/Russian UI, appearance controls, mobile layouts and browser notifications.
- Telegram destinations/shared projects, mirrored prompts, progress, attachments, dictation, questions, rich history/replies, images and optional voice summaries.

Capability depends on protocol, credentials and provider support. The presence of an integration surface is not a guarantee of every external service operation. [User guides](README.md#guides) and [manual scenarios](tests.md) describe the supported flows and their limits.

## Routes and transport

Vue Router uses hash history: `#/`, `#/thread/:threadId`, `#/skills`, `#/automations`; `/new-thread` redirects home and unmatched routes fall back home. Route state and selected-thread state are synchronized by App watchers. Opening the home route follows the new-chat flow; retaining a stored selected ID does not imply unconditional route restoration.

The main browser RPC endpoint is `POST /codex-api/rpc`, body `{ method, params }`, response `{ result }` or an HTTP error. The bridge also implements app-local helpers, so not every method in this envelope is a raw Codex protocol method. The native child receives JSON-RPC IDs over stdin; stdout is framed incrementally by `createJsonRpcLineReader`. Notifications and server requests are forwarded to subscribers.

| Endpoint family | Purpose |
| --- | --- |
| `/codex-api/ws`, `/codex-api/events` | Primary WebSocket notifications and SSE fallback; teardown/reconnect must clean up subscriptions. |
| `/codex-api/meta/methods`, `/meta/notifications` under the same prefix | Runtime protocol discovery. |
| `/codex-api/server-requests/pending`, `/server-requests/respond` under the same prefix | Pending requests and accepted replies, including app-local asynchronous questions. |
| `/codex-api/thread-queue-state` | GET/PUT full persisted queue snapshot with concurrency revision. |
| `/codex-api/workspace-roots-state`, `/project-root`, `/project-root-suggestion` under the same prefix | Shared project roots/order, local creation and suggestions. |
| `/codex-api/project-zip`, `/project-import` under the same prefix | Export/import project and matching history. |
| `/codex-api/thread-terminal/*`, `/codex-api/thread-terminal-snapshot` | Terminal status/commands/attach/input/resize/close and recent-output snapshot. |
| `/codex-api/preferences/technical-model` | GET/PUT per-provider technical model choices. |
| `/codex-api/telegram/config`, `/telegram/configure-bot`, `/telegram/status` under the same prefix | Saved bot settings and active status. |
| `/codex-api/{zen,openrouter,custom}-proxy/v1/responses` | Local Responses-compatible provider adapters. |
| `/codex-local-image`, `/codex-local-file`, `/codex-local-browse/*`, `/codex-local-edit/*` | Host file rendering/browsing/editing for the local-user application. |

This is an endpoint map, not an exhaustive generated API reference. Read the corresponding middleware/gateway for request schemas and the [Codex reference](documentation/APP_SERVER_DOCUMENTATION.md) for native RPC. Account/skills/automation routes have their own implementation helpers.

## State and event reconciliation

`useDesktopState` separates persisted messages from live agent/reasoning/plan/command/file overlays and tracks progress/errors per thread. High-frequency item events update local overlays. Structural events schedule debounced reconciliation; thread list and message refreshes are selective rather than a full fetch per streaming fragment.

List/detail loads coalesce concurrent requests and reuse recent results. Initial list pagination is followed by background pages, paused while turns are active. Opening history can load earlier turns without fetching every conversation. Stale reads must not replace newer thread/queue/selection state.

Message rendering uses bounded message/inline/Markdown/highlight caches and `v-memo`; highlighter loading is lazy. Bridge history sanitization externalizes inline images to local files before browser delivery, without rewriting the canonical JSONL log. Payload bounds/caches are implementation safeguards, not an assertion of measured latency on every host.

Persistence spans browser localStorage/sessionStorage, app files in CODEX_HOME, Codex-owned history/SQLite state and temporary media. See [Data and operations](docs/operations.md) for the ownership map and restart/backup contract. Browser-local version links and recovery copies are not server-wide state.

## Queue and submission contract

- The persisted `thread-queue-state` key is in `.codex-global-state.json`. Queue reads return an `ETag` revision.
- PUT sends the complete normalized snapshot with `If-Match`. Missing revision returns **428**; stale revision returns **412**. The client must read/reconcile before retrying instead of overwriting newer work.
- Client writes and backend drains share serialized state mutation. Each queued message retains captured model, effort, mode, text/attachments and skills.
- BackendQueueProcessor reacts to completion and schedules recovery drains, with per-thread processing guards. An unreadable snapshot is not an empty queue.
- Once turn/start is accepted, a later tail-read failure must not restore/replay that accepted queue item. Rejected starts have separate recovery handling. This is not a universal exactly-once transport guarantee.
- Unconfirmed foreground sends retain a per-tab sessionStorage copy through navigation/reload, not tab/session closure. Recovery is explicit; it must not overwrite newer input or silently submit after refresh.

## Message versions and files

Editing a completed prompt uses experimental `thread/fork.beforeTurnId`, validates the resulting boundary and starts the edited turn in a new chat. A failure leaves a recoverable editor/draft rather than truncating the source history. Version relationships are browser-local; Codex stores the actual separate chats.

Forked versions share cwd. Conversation edits do not run thread rollback or file rollback. Explicit file Undo/Redo is a separate action; worktrees are the way to isolate filesystem histories. Legacy rollback scenario documents remain labelled historical, not the current edit UX.

## Telegram and technical workers

Bot settings persist, but current chat/thread mappings and one pending choice per chat are in memory. An unlinked message waits for destination selection before media download/transcription/turn start. Shared project code prevents names/paths becoming prompts and prevents overwriting an existing folder.

Accepted WebUI prompts mirror to linked chats; Telegram prompts are not echoed. Completed progress is optional and ordered; final delivery is scoped to the completed turn. Asynchronous question answers are shared across clients, with per-request acceptance guards and Telegram button-answer receipts after acceptance. Rich replies preserve image/text order and only use specified fallback paths, avoiding automatic second delivery after ambiguous failures.

Technical title workers run after the first accepted text prompt and preserve manual names. Voice adds a bounded technical-model summary plus an optional Realtime recording; it never blocks the already delivered text. Jobs are serialized/bounded/cancellable. Every new Realtime session must acknowledge the fixed Spruce voice before speech is submitted. See [Telegram](docs/telegram.md) for exact user-visible behavior and limits.

## Verification and maintenance

CI runs unit tests and production build. [Development](docs/development.md) defines local commands, the ESM executable smoke, browser/performance checks and provider Docker requirements. [tests.md](tests.md) is a manual index, not an acceptance ledger. Record test evidence against exact SHAs and distinguish fixtures from real app-server and real external clients.

Use [AGENTS.md](AGENTS.md) for clean-worktree/PR workflow and authorization. Keep docs synchronized with behavior; the Wiki stores source-backed topic knowledge and Git history provides chronology. Future protocol methods are not automatically planned product features.
