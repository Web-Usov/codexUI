# Chat, queue and message versions

## Send, steer and queue

Choose a project and model, type a request, and attach files/images or skills as needed. Plan mode requests a plan rather than ordinary execution. While a response is running, composer controls remain usable for the next submission. With an empty draft, Stop interrupts the current turn.

The in-progress send mode has two choices:

- **Queue** saves a follow-up for a later turn. Reorder queued rows by dragging, or use their Edit, Steer and Delete controls.
- **Steer** sends an adjustment to the running turn. Its acceptance depends on the active turn and app-server protocol.

A queued message captures its model, Thinking level, collaboration mode, attachments and skills when added. Later composer changes do not rewrite it. Queues live on the server and survive browser refresh; the backend can drain them while no browser tab is open. The server process must still be running, and restart/recovery depends on the app-server state.

Several tabs can view a queue. If another tab or the backend has changed it, reload the latest queue before retrying your edit. A failed initial read is not treated as an empty queue. See the [queue contract](../PROJECT_SPEC.md#queue-and-submission-contract) for concurrency details.

## Recover an unconfirmed submission

If a send fails or is not acknowledged, CodexUI keeps a browser-local recovery copy associated with the source/newly created chat. Use **Restore draft** to restore text, images, files and skills, inspect it, and send manually. Use **Discard copy** if no longer needed.

Restore is disabled while newer draft input is present, so it cannot overwrite that input. Navigation and reload retain the per-tab sessionStorage copy; closing the tab/session does not. Acknowledged, discarded and successfully queued submissions stop appearing as failed sends. CodexUI does not automatically replay an uncertain submission: check the conversation before resending, since the server may already have accepted it.

## Edit as a new version

Use **Edit message** on a completed user prompt, change it and choose **Send as new version**. CodexUI forks the conversation before that turn and submits the edited prompt in the new chat. The original conversation remains available. Version arrows navigate the browser-local links between these conversations.

This is conversation branching. It does not revert files or create an isolated working directory: the versions share the project's folder. Use explicit file **Undo/Redo** or a separate worktree when you intend to change/isolate filesystem state. Version links live in this browser; the actual chats remain in Codex history. Editing requires app-server support for experimental `thread/fork.beforeTurnId` and will report failure rather than send against an unsupported history boundary.

## History and files

Message dates/times use local display of stored events and labelled turn boundaries. Markdown supports links, inline code/emphasis, code blocks and images. Absolute local file/image links, `file://` URLs and `sandbox:/absolute/path` links are served by the host, so their paths refer to the server's filesystem. Sandbox links preserve Markdown labels and support encoded filename characters; the referenced file must exist on this host. Large inline images in historical payloads are externalized for browser rendering; this does not compact the underlying Codex logs.

Attach a file by picker, drag/drop or supported paste; generated images can render inline. A shared file path must exist on the server. Project ZIP export includes project files and matching chat JSONL under `.codex-project/chats/`; import rewrites paths and provider/model context for the destination. It is not a full backup of account authorization or every runtime preference. Exports stream with backpressure and omit generated/git-ignored content; imports buffer the selected ZIP once.

## Terminal

Open the terminal with the header button or Ctrl/Cmd+J. Each chat has its own PTY context; the new-chat screen uses the selected folder. Hide/reopen or browser refresh can reattach to a live session. **New** adds a tab, **Close** terminates the active PTY. Server restart ends these processes; restoration of recent output is not process restoration.

The adjacent command menu discovers package scripts, Make targets and root/scripts shell or cmd files from the current project. Selection sends a command into the attached terminal. An unavailable PTY disables the terminal control with an explanation. The runtime first tries `node-pty`, then the optional prebuilt `@lydell/node-pty` fallback.

## Subagents and questions

The **Subagents** panel shows activities reported in the loaded parent history: task text, latest reported state, model/Thinking when provided and **Open chat** for an accessible child conversation. Expanding it does not fetch every child chat. A reported state is not independent monitoring of every child process; loading earlier turns can reveal more activity.

Structured live questions appear above the composer. Choose/type every answer and press **Send**. Linked Telegram chats can answer the same questions; the first complete accepted answer resolves the shared request. These are separate from permission approvals and ordinary chat messages. See [Telegram](telegram.md).

Manual scenarios: [composer/rendering](../tests/chat-composer-rendering/index.md), [thread state](../tests/thread-loading-state/index.md), [message versions](../tests/git-worktrees-rollback/user-message-edit-action-replaces-rollback-button.md).
