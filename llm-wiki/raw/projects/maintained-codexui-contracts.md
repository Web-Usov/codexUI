# Maintained CodexUI contracts

This source snapshot describes the maintained Web-Usov/codexUI continuation. Behavioral evidence is the implementation at `5e7679abe907aeefa93d619e5101031cbc9047e1`, including the voice feature merge. Documentation identity/workflow follows this repository's origin and AGENTS.md. This is topic source material, not an acceptance report.

## Identity and delivery

The origin repository is Web-Usov/codexUI; the immediate predecessor is friuns2/codexUI, based on Pavel Voronin's codex-web-local. Product documentation uses CodexUI, while inherited package/CLI/storage identifiers remain compatible. The maintained delivery path is a reviewed source checkout plus build. An inherited npm tag is not proof of that source. The upstream main ref preserved locally is 0bc800e.

## Chat state

useDesktopState separates live overlays, persisted history, selected models/efforts and queued messages. Model catalogs advertise Thinking values; preferences and queued turn parameters are contextual. The queue lives in .codex-global-state.json under thread-queue-state. GET returns ETag; PUT requires If-Match, missing revision returns 428 and stale revision returns 412. Backend drains and client writes share serialized mutation. Failure after an accepted start must not replay it merely because a later read fails.

Browser recovery copies retain unconfirmed text/images/files/skills across navigation/reload for explicit restoration. Edited completed prompts fork beforeTurnId into separate chats; source history stays intact, file rollback is separate, working directory is shared and version relationships are browser-local.

## Optional clients and preferences

Languages are en, zh-CN and ru. Explicit localStorage selection precedes build-time VITE_DEFAULT_UI_LANGUAGE, then English. There is no browser locale auto-detection. Notifications start off, require secure context/permission/open client, and cover successful completion and actionable requests. Production worker coordinates tabs; focused-view alerts are suppressed.

Subagent UI renders reported activities in loaded history with child links, not independent exhaustive monitoring. TerminalManager tries node-pty then @lydell/node-pty; the header toggles the PTY, quick commands use a separate menu, New adds a tab. Browser reattach can restore a live session's recent output; restart does not restore processes.

TechnicalModels/TechnicalTitles use per-provider preferences and separate ephemeral workers for semantic chat names after the first accepted text. Manual names are preserved and failures keep initial titles. Technical requests consume provider/account allowance. Telegram voice uses the native Codex technical preference and account, independently of the answer's provider.

## Telegram

Saved config is telegram-bridge.json; current thread bindings and pending choices are in memory. Destination selection waits before download/transcription/send and uses shared WorkspaceProjects. Accepted WebUI prompts mirror, Telegram prompts do not echo. Optional completed progress and image previews are ordered. Media without a caption keeps its request empty. Incoming voice uses Codex dictation.

AsyncQuestions is shared between WebUI/Telegram; a complete accepted response resolves it, with button-answer receipts after acceptance. Rich replies/history have bounded media/text and specified fallbacks; ambiguous delivery errors do not trigger duplicate sends. Optional bounded voice jobs summarize the delivered final answer, verify Spruce/orbit on each new Realtime call, render WebRTC Opus and upload one quiet reply note. Failed voice does not replay text. Voice has Node 22+/werift/auth/connectivity requirements.

## Providers and engineering

Custom endpoint overrides apply after conversion with protected structural fields. Valid thread-id/session-id is forwarded as session-id and x-opencode-claude-session. System/developer/instructions content becomes one leading system message in Chat conversion. Zen dispatch uses a shared per-model catalog, with native Responses/raw payloads or tool-capable translated streams; its contract lives in wiki/zen-hybrid-routing.md.

AGENTS.md requires live clean-worktree checks, intentional conflict handling, PR-first merge paths, exact-head verification and separate authorization for merge. Code/tests/docs do not make a local-only merge equivalent to GitHub acceptance. Unit, fixture, real app-server and real external client evidence remain distinct. Raw Wiki files are immutable and Git history provides chronology.

## Evidence paths

- [State](../../../src/composables/useDesktopState.ts), [queue/bridge](../../../src/server/codexAppServerBridge.ts).
- [Recovery](../../../src/components/content/composerRecovery.ts), [versions](../../../src/utils/messageVersions.ts), [fork boundary](../../../src/api/codexGateway.ts).
- [Notifications](../../../src/composables/useThreadNotifications.ts), [language](../../../src/composables/useUiLanguage.ts), [subagents](../../../src/api/normalizers/subagents.ts).
- [Terminal](../../../src/server/terminalManager.ts), [technical tasks](../../../src/server/technicalTasks.ts).
- [Telegram](../../../src/server/telegramThreadBridge.ts), [choices](../../../src/server/telegramThreadChoice.ts), [shared projects](../../../src/server/workspaceProjects.ts), [questions](../../../src/server/asyncQuestions.ts).
- [Voice](../../../src/server/codexVoice.ts), [voice delivery](../../../src/server/telegramVoice.ts), [rich replies](../../../src/server/telegramRichMessage.ts).
- [Custom proxy](../../../src/server/customEndpointProxy.ts), [shared adapter](../../../src/server/unifiedResponsesProxy.ts), [Zen contract](../../../wiki/zen-hybrid-routing.md).
- [Repository workflow](../../../AGENTS.md), [package metadata](../../../package.json), [protocol snapshot](../../../documentation/APP_SERVER_DOCUMENTATION.md).
