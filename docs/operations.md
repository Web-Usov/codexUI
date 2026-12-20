# Data and operations

## State ownership

`CODEX_HOME` defaults to `~/.codex`. Keep the server user's home and environment consistent across restarts. A different home means a different Codex history, authorization and app configuration.

| Location | Ownership and contents |
| --- | --- |
| Codex home: `auth.json`, `config.toml`, `sessions/`, indexes and SQLite state | Codex authorization, configuration and conversation history. The bridge also consults session JSONL and SQLite metadata for some history/import behavior. |
| `$CODEX_HOME/.codex-global-state.json` | Shared workspace roots/order/labels, thread titles/pins and the `thread-queue-state` queue key, among other app preferences. |
| `$CODEX_HOME/webui-free-mode.json` | Provider selection/configuration and provider keys. |
| `$CODEX_HOME/telegram-bridge.json` | Bot configuration, allowed IDs, discovered chat IDs, progress/voice preferences. Thread bindings and pending choices are in memory. |
| `$CODEX_HOME/technical-models.json` | Technical model preference by provider. |
| `$CODEX_HOME/automations/` | Thread/project automation definitions. |
| `$CODEX_HOME/skills/`, `prompts/` | Installed skill and saved prompt content used by app surfaces. |
| `$CODEX_HOME/codexui-password` and auth-session state | Generated server password and persisted browser-login sessions (`webui-auth-sessions.json`, cookie `portal_session`). Treat these as credentials. |
| Browser localStorage / sessionStorage | Language/appearance, notification settings, model/effort context, drafts/recovery copies, version links and local display state. Many keys retain the `codex-web-local.*` prefix for compatibility. |
| Server memory | Running app-server/PTY processes, notification listeners, caches, Telegram bindings/pending choices and voice jobs. |
| OS temporary directory | Externalized inline media, temporary upload/processing artifacts. This is not the canonical Codex history backup. |

Project files live outside Codex state in their working folders. A project ZIP includes matching exported conversation JSONL, but not a full account/state/browser backup. Check [Chat and files](chat.md#history-and-files).

Recovery copies use per-tab sessionStorage and survive refresh, not closing the tab/session. Version navigation links use localStorage and can outlive a tab. Do not equate either with server-backed history.

## Back up and update

1. Record the running source SHA/version, start command, CODEX_HOME, runtime options and actual bound port. Preserve the previous build and a rollback checkout.
2. Arrange an idle window: active turns, backend queues and terminal commands may still run without an open browser. Stop/drain or deliberately preserve pending work before restarting.
3. Back up the project folders and the complete relevant Codex home using an appropriate consistent backup for SQLite files. Preserve credentials privately. Export browser-local drafts/version links separately if needed; a server-only backup cannot restore them.
4. Fetch/review the target revision in a separate clean checkout/worktree, reuse compatible dependencies when local policy permits, and run tests/build there.
5. Switch the deployment to the reviewed build using its service manager and original environment. Pulling Git alone does not rebuild `dist/` or replace an already running process. Restart instructions depend on the installation; this repository does not assume a particular home-lab systemd unit.
6. Verify the served build, account/provider readiness, history, queue state and terminal availability. Reload clients when assets change. Reconnect Telegram to its thread after restart.

If acceptance fails, restore the previous checkout/build and its recorded environment. If state changed incompatibly, use the matching preserved backup following the installation's recovery procedure. Do not delete the live home, logs, project files or queues to make rollback appear clean.

## Restart and disconnection behavior

Browser refresh does not restart the backend. A running backend can continue queued turns. A lost browser acknowledgement is not proof that a turn failed; inspect history before manually restoring a prompt.

Service restart ends app-server/PTY processes and clears in-memory Telegram thread bindings/choices. The next unlinked bot message asks for a destination; it is not automatically sent to a guessed new thread. Settings and queues remain on disk. A terminal output snapshot or browser-local version link is not a checkpoint of running processes.

Voice jobs can expire, be cancelled, lose their chat binding or fail independently of an already delivered text reply. Disable voice and save to cancel outstanding recordings. Never automatically replay text because audio failed.
