### Feature: Telegram bot token stored in dedicated global file

#### Prerequisites
- App server is running from this repository.
- A valid Telegram bot token is available.
- At least one Telegram user ID is available for allowlisting.
- Access to `~/.codex/` on the host machine.

#### Steps
1. In the app UI, open Telegram connection and submit a bot token plus one or more allowed Telegram user IDs.
2. Verify file `~/.codex/telegram-bridge.json` exists.
3. Open `~/.codex/telegram-bridge.json` and confirm it contains `botToken` and `allowedUserIds` fields.
4. Restart the app server and call Telegram status endpoint from UI to confirm it still reports configured.

#### Expected Results
- Telegram token is persisted in `~/.codex/telegram-bridge.json`.
- Telegram allowlisted user IDs are persisted in `~/.codex/telegram-bridge.json`.
- Telegram bridge remains configured after restart.

#### Rollback/Cleanup
- Remove `~/.codex/telegram-bridge.json` to clear saved Telegram token.

### Feature: Optional Telegram progress messages

#### Prerequisites
- Use an isolated `CODEX_HOME` and a test bot with one allowlisted test chat, or a local Telegram API fixture. Do not copy production credentials. Use only synthetic text.
- For a local smoke test, use loopback, an isolated Codex app-server and a scripted model response. Check event phases and delivery order within five minutes. Stop test processes after the run.

#### Steps
1. Open Settings → Telegram with an older configuration lacking `sendProgress`. Verify that **Receive progress messages** is unchecked. Map the chat with `/thread <id>`.
2. Run a task that produces a visible commentary message, a tool event and a final answer. Check that the only assistant message is the final answer.
3. Check **Receive progress messages**, save, reload, and confirm the checkbox stays checked. Repeat the task from the browser and from Telegram.
4. Request an update containing a link and inline code, followed by a long final answer. Rename the thread, repeat the task and check the new title. Then send `/current`.
5. Restart the test app and Codex app-server with the same isolated home. Do not open the saved thread in a browser. Use `/threads` in Telegram, select that thread, wait for the history, then send a unique message. Repeat with `/thread <id>` after another restart. Check the original thread for exactly one new user message and one final reply. Try a turn with commentary followed by cancellation, then a different unmapped thread.
6. Uncheck the option, save and repeat step 2 without restarting.
7. Pick a thread containing user text, progress, an interactive question and a final reply from `/threads`. Run `/history` before sending another prompt. Repeat with a long thread, an empty thread and a legacy reply without a phase.

#### Expected results
- When enabled, each completed commentary or partial answer arrives once, in order, before the final answer. No deltas, reasoning items, tool output, repeated progress on cancellation or messages from unmapped threads arrive.
- With progress enabled, every chunk starts with 🟡 for updates or 🟢 for the final reply followed by the bold Codex thread title. The body starts on the next line. Progress prose is italicized and code stays monospaced. After renaming, the header shows the updated title. Links and final Markdown retain their formatting. Commands and final replies with progress disabled have no markers.
- The picker and `/history` show the same recent entries in order. Check 🔵 for user messages, 🟡 for progress, ❓ for structured questions and 🟢 for final or legacy replies. No role labels are added. A long preview fits in one message with up to 12 entries and keeps the first visible icon after truncation. An empty thread keeps its existing notice.
- The setting applies to every mapped chat for the bot. Each chat receives only its own thread. Saving chat IDs preserves the setting. The final answer arrives once in either mode.

#### Rollback/Cleanup
- Uncheck the option and save. Discard only the isolated test home and fixture data.

### Feature: Web prompts, Telegram attachments, dictation and interactive answers

#### Prerequisites
- Use the isolated setup above with a synthetic Telegram API and model, a dummy dictation response, and two test threads. Use only disposable test files. Check each local scenario within five minutes and inspect the packed CLI on loopback.

#### Steps
1. Map one thread. Send a uniquely named prompt from the browser, then queue another. Send a third prompt from Telegram and a fourth in the unmapped thread.
2. Send a document and a photo without captions. Inspect both user messages in the WebUI and compare with uploads made there without text. Repeat with captions, including `/newthread`. Send a voice note, an oversized file and a voice note with an empty transcription. Repeat with an unauthorized sender.
3. Produce an asynchronous question during a running turn. Refresh the browser, select an option and send it. Repeat with a custom answer in Telegram, a multi-question prompt, a thread change and a cancelled turn. Try an old button after answering in the other client.

#### Expected results
- Only accepted browser prompts in the linked thread are mirrored once with a blue marker. Telegram messages do not echo. Generated attachment paths are omitted.
- Each valid attachment reaches the selected thread once. Without a caption the user request is empty. With a caption only that text appears as the request, even if it looks like a bot command. The voice note arrives as text. Failures are reported without starting a turn or exposing credentials. Unauthorized users cannot download files or submit answers.
- Both clients can answer while work continues. Only one answer is accepted for the original turn. Old buttons cannot start a turn or affect another thread.

#### Rollback/Cleanup
- Disconnect the test bot. Stop the isolated CLI and discard the test home and uploaded test files.
