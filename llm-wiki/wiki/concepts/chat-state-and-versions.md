# Chat state, recovery and versions

Queues are server state; drafts, recovery copies and version relationships have browser-local components. A failed read is not an empty queue, and an unconfirmed foreground send requires explicit restoration rather than automatic replay.

Queue GET returns ETag and PUT requires If-Match: 428 for missing revision, 412 for stale revision. Server drains and client mutations share serialization. Captured model/Thinking/mode travel with each item; a later tail-read failure cannot replay an already accepted start.

Editing a completed prompt forks beforeTurnId and sends a new version while preserving source history. The conversations share cwd and no files are automatically reverted. Explicit filesystem Undo/Redo and worktree isolation are separate operations. Version links are browser-local; Codex owns the separate chat histories.

Sources: [maintained contracts](../../raw/projects/maintained-codexui-contracts.md). See [chat guide](../../../docs/chat.md) and [queue contract](../../../PROJECT_SPEC.md#queue-and-submission-contract).
