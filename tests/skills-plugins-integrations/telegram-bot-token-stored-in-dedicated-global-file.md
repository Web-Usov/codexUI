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
2. Run a task that produces a visible commentary message, a tool event and a final answer. Check that only the answer arrives.
3. Check **Receive progress messages**, save, reload, and confirm the checkbox stays checked. Repeat the task from the browser and from Telegram.
4. Request an update containing a link and inline code, followed by a long final answer. Rename the thread, repeat the task and check the new title. Then send `/current`.
5. Restart the test app and Codex app-server with the same isolated home. Do not open the saved thread in a browser. Use `/threads` in Telegram, select that thread, wait for the history, then send a unique message. Repeat with `/thread <id>` after another restart. Check the original thread for exactly one new user message and one final reply. Try a turn with commentary followed by cancellation, then a different unmapped thread.
6. Uncheck the option, save and repeat step 2 without restarting.

#### Expected results
- When enabled, each completed commentary or partial answer arrives once, in order, before the final answer. No deltas, reasoning items, tool output, repeated progress on cancellation or messages from unmapped threads arrive.
- With progress enabled, every chunk starts with 🟡 for updates or 🟢 for the final reply followed by the bold Codex thread title. The body starts on the next line. Progress prose is italicized and code stays monospaced. After renaming, the header shows the updated title. Links and final Markdown retain their formatting. Commands and final-only mode have no markers.
- The setting applies to every mapped chat for the bot. Each chat receives only its own thread. Saving chat IDs preserves the setting. The final answer arrives once in either mode.

#### Rollback/Cleanup
- Uncheck the option and save. Discard only the isolated test home and fixture data.
