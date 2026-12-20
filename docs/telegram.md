# Telegram

Use the same Codex conversations from Telegram and the [WebUI](../README.md). Install the [maintained source build](getting-started.md) first.

## Set up the bot

1. Create a bot with Telegram's BotFather and keep its token private.
2. Open **Settings → Telegram** in CodexUI and enter the bot token.
3. Send your bot a message. The rejection message shows your Telegram user ID. Copy that ID to **Allowed Telegram user IDs** and save. You can also use `/whoami` once authorized.
4. Allow multiple IDs separated by commas or newlines. An empty list rejects incoming messages; an explicit `*` allows every Telegram user, so use explicit IDs for a personal bot.
5. Send a prompt and choose its destination, or use `/threads` to connect a chat.

The WebUI stores the bot settings in `$CODEX_HOME/telegram-bridge.json`. Token, allowed IDs, progress and voice settings persist; chat-to-thread bindings do not survive a service restart. Both checkboxes start off. Settings apply to every linked chat, not just the browser used to save them.

For environment-based startup, set these before launching the built CLI:

```bash
export TELEGRAM_BOT_TOKEN="<your-telegram-bot-token>"
export TELEGRAM_ALLOWED_USER_IDS="<your-telegram-user-id>,<optional-second-id>"
export TELEGRAM_DEFAULT_CWD="$PWD"
node dist-cli/index.js --no-tunnel --no-open
```

`TELEGRAM_DEFAULT_CWD` defaults to the server's working directory. Saved nonempty bot configuration is applied after environment initialization; use one configuration method consistently. Saving in the WebUI replaces the active configuration. Do not run a second poller or `getUpdates` against a bot already used by this bridge.

## Commands and destinations

Bot commands:

- `/start` show quick help and thread picker
- `/threads` list recent threads and pick one
- `/newthread` choose a local project, create one or use the default directory for a new thread
- `/thread <threadId>` map current Telegram chat to an existing thread
- `/current` show currently connected thread for this chat
- `/history` show recent history for current thread
- `/status` show bridge/mapping status
- `/whoami` show your Telegram user/chat IDs and authorization state
- `/help` show command reference

Thread links live for the current service session. If no thread is linked (including after a restart), send your message as usual. The bot asks where to send it. **Create a new thread** opens the same project picker as `/newthread`. **Choose an existing thread** lists recent threads. Selecting a destination sends the original message once and connects the chat for subsequent messages. **Cancel** discards the pending message.

The picker uses the WebUI workspace. Saved local folders follow the shared project order and labels. Without saved roots, projects come from non-archived threads. Use the arrows and **More projects** to browse. **Default folder** keeps the configured `TELEGRAM_DEFAULT_CWD` behavior. Choosing a project starts the thread in that folder. With `/newthread` the previous link stays in place until the new thread starts. Send the first prompt after the bot confirms the switch.

To create a local project, choose **Create a project** and send one folder name. The suggested parent is the parent of the selected project, then the parent of the first listed project, with the server user's home as fallback. Use **Change folder** to enter an existing absolute parent path on the server. Review the full path and tap **Create project and thread**. Folder names and paths are form fields and never become prompts. Both clients use the same creation and registration code. An existing folder is never overwritten. When saving the first project, CodexUI keeps the project folders already visible through thread history in its workspace list.

Only the sender can choose. The bot holds one pending message per chat in memory for up to 10 minutes. It waits for your choice before downloading files, transcribing voice notes or starting a turn. A second message while you are choosing gets a reminder and must be resent. After expiry or another restart, send the pending message again. While choosing, `/threads` opens the same picker. Finish or cancel the choice before using `/thread` or `/newthread`.

After you pick a thread from `/threads`, the bot shows the same recent history as `/history`. Each entry starts with 🔵 for your messages, 🟡 for progress, ❓ for interactive questions or 🟢 for final replies and older replies without a phase. The preview fits up to 12 entries in one message, even when live progress is off.

In **Settings → Telegram**, enable **Receive progress messages** and save to forward completed Codex progress updates to all linked chats, each for its own thread. This is off by default. With updates enabled, each message begins with 🟡 for progress or 🟢 for the final reply, followed by the Codex thread title in bold. The body starts on the next line. Progress text is italicized. Only text marked as commentary or a partial answer is forwarded early. Text without a phase label waits for the final reply.

**Receive progress messages** also shares local images Codex opens in that thread, including screenshots that may contain private information. Each completed WebUI image preview (`imageView`) arrives as a separate 🟡 message in order, even without a text caption. Previews support local PNG, JPEG, WebP and GIF files up to 10 MiB each. The bot omits the original file name and path. History does not resend these files. Streaming fragments, reasoning events and other tool output are excluded.

In **Settings → Telegram**, enable **Receive voice replies** to add one short AI-generated voice note to each successfully delivered final answer. The note replies to the Telegram post (or the last part of a split message) with notifications muted. Text still arrives immediately. Progress updates, user messages, interactive questions and history stay text-only for this feature. Both Telegram checkboxes are independent, off by default and apply to all linked chats.

Voice replies require Node.js 22+, the optional `werift` package, a ChatGPT sign-in in Codex CLI, and Codex Realtime v3 over WebRTC with outbound media connectivity. Tested with Codex CLI 0.177.3. The server sends a bounded, cleaned version of the final answer to the Codex technical model, then sends its spoken summary to Codex Realtime. This uses your account limits even if the answer came from a different provider. The technical model preference for Codex applies, falling back to the configured Codex default. Each step runs in a separate ephemeral thread. No microphone, separate API key or external speech provider is required.

Telegram uses one fixed speaker, **Spruce** (`orbit`), in every chat. With Codex CLI 0.177.3, the account must already have Spruce selected. The bot checks the account preference and waits for Realtime to acknowledge the same voice on each new call. It does not change account settings. If the check fails, only the text is delivered. Intonation and pacing can still vary. Each recording ends its own call to avoid streaming silence between messages.

The summary aims for 15–40 seconds in the language of the answer and may omit details. Refer to the text for exact commands, identifiers and important decisions. Unavailable audio, cancellation, a changed chat binding or an overloaded queue can leave a text-only reply. A failed voice upload never retries the text. Disable **Receive voice replies** and save to cancel outstanding recordings.

A linked chat also receives accepted WebUI prompts (🔵), including queued prompts when they start. Only link trusted chats. This shares the user's text even when progress is off. Telegram-originated prompts are not echoed. Documents and photos become Codex attachments. Only the caption, if present, supplies the prompt. An uncaptioned upload leaves the request empty, just like in the WebUI. Downloads are limited to 20 MB per file. Voice notes are sent to the Codex dictation service using the signed-in account. Their transcript is submitted as text. Audio sent as a file remains an attachment.

For structured asynchronous questions (❓), choose an option or type an answer above the WebUI composer and press **Send**. In Telegram, tap an inline option or use **Reply** on the question to type your answer. Multiple questions are asked in sequence in Telegram. The first complete response from either client goes to the running turn. The controls expire when the turn ends. Ordinary messages and permission approvals are separate.

Once Codex accepts the complete response, the bot replies to each question answered by button with 🔵, the thread title and the full selected option. These replies appear only in the chat where you tapped the buttons, even with progress disabled. Typed Telegram answers stay in the conversation without a second copy.

Final replies use Telegram [Rich Messages](https://core.telegram.org/bots/api#sendrichmessage). Text and images appear in order inside one post, with the thread title shown once when progress is enabled. Rich Markdown supports headings, lists, tables and code. Progress updates and mirrored prompts still use regular messages.

Absolute local paths and `file://` images are uploaded with the post. Telegram fetches HTTPS images directly. GIF and SVG files use document blocks. The bridge handles up to eight images per reply and 10 MiB per local image. Missing images get a notice. Image examples in code and user prompts stay literal.

The thread picker and `/history` show one rich preview of up to 12 recent entries within a 3500-character budget. The preview shows image labels without reopening old files. Telegram receives the previous message format if a post exceeds the bridge's 32,768-character limit or Telegram explicitly rejects the format or upload. A timeout, rate limit or ambiguous server response does not trigger a second delivery.


See [Models and providers](models-and-providers.md) for the shared technical-model setting, and [Compatibility](compatibility.md) for voice dependencies.
