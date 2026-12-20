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
8. For history formatting, include a literal user message `**example**` and an assistant reply with over 3500 characters of filler followed by ``Compare `one_id` and `two_more_ids`.``, a line of three hyphens, a heading, bold text and a link with underscores in its URL. Check both the picker and `/history`. In the fixture, reject the first HTML send with a Telegram entity error.

#### Expected results
- When enabled, each completed commentary or partial answer arrives once, in order, before the final answer. No deltas, reasoning items, command output, repeated progress on cancellation or messages from unmapped threads arrive.
- With progress enabled, every chunk starts with 🟡 for updates or 🟢 for the final reply followed by the bold Codex thread title. The body starts on the next line. Progress prose is italicized and code stays monospaced. After renaming, the header shows the updated title. Links and final Markdown retain their formatting. Commands and final replies with progress disabled have no markers.
- The picker and `/history` show the same recent entries in order. Check 🔵 for user messages, 🟡 for progress, ❓ for structured questions and 🟢 for final or legacy replies. No role labels are added. A long preview fits in one message with up to 12 entries and keeps the first visible icon after truncation. An empty thread keeps its existing notice.
- Both identifiers stay monospaced, the divider is visible, the heading and emphasis are bold and the link target stays intact. A rejected HTML preview falls back to readable text with the URL, without heading or bold markers. Check literal user text separately in a short preview where it fits.
- The setting applies to every mapped chat for the bot. Each chat receives only its own thread. Saving chat IDs preserves the setting. The final answer arrives once in either mode.

#### Rollback/Cleanup
- Uncheck the option and save. Discard only the isolated test home and fixture data.

### Image previews during Telegram progress

#### Prerequisites
- Use a disposable Codex home, the packaged CLI and a real app-server on isolated loopback with a synthetic model and Bot API. Use two different test PNGs and a mapped test chat. Limit the check to five minutes. Keep live credentials and chats out of the test.

#### Steps
1. In Settings → Telegram, verify the help text mentions image previews in both light and dark themes. Enable **Receive progress messages** and start a turn with commentary, two successive `view_image` calls, another progress update and a final answer. Compare the completed `imageView` items with the multipart requests. Request `/history` afterwards.
2. Repeat with progress disabled. In the notification fixture, replay a completed item, hide one item, remove one file and switch the chat to a different thread while an image is queued.

#### Expected results
- With progress on, each visible preview arrives once between the text updates with 🟡 and the bold thread title. The uploads match the source bytes. The final reply arrives once. History does not upload the images again.
- Disabled, hidden, duplicate and stale previews cause no uploads. A missing file never exposes its path or prevents the final reply.

#### Rollback/Cleanup
- Stop the isolated processes and discard only their temporary home and test files.

### Feature: Web prompts, Telegram attachments, dictation and interactive answers

#### Prerequisites
- Use the isolated setup above with a synthetic Telegram API and model, a dummy dictation response, and two test threads. Use only disposable test files. Check each local scenario within five minutes and inspect the packed CLI on loopback.

#### Steps
1. Map one thread. Send a uniquely named prompt from the browser, then queue another. Send a third prompt from Telegram and a fourth in the unmapped thread.
2. Send a document and a photo without captions. Inspect both user messages in the WebUI and compare with uploads made there without text. Repeat with captions, including `/newthread`. Send a voice note, an oversized file and a voice note with an empty transcription. Repeat with an unauthorized sender.
3. Produce an asynchronous question during a running turn. Refresh the browser, select an option and send it. Repeat with a custom answer in Telegram, a multi-question prompt, a thread change and a cancelled turn. Try an old button after answering in the other client.
4. With progress off, tap a Telegram option longer than its button label. Repeat with progress on. In a multi-question form, tap one option and type the other answer. Replay an old callback, simulate a failed turn steer and retry it. Inspect the messages in the originating chat, another linked chat and the app-server turn.

#### Expected results
- Only accepted browser prompts in the linked thread are mirrored once with a blue marker. Telegram messages do not echo. Generated attachment paths are omitted.
- Each valid attachment reaches the selected thread once. Without a caption the user request is empty. With a caption only that text appears as the request, even if it looks like a bot command. The voice note arrives as text. Failures are reported without starting a turn or exposing credentials. Unauthorized users cannot download files or submit answers.
- Both clients can answer while work continues. Only one answer is accepted for the original turn. Old buttons cannot start a turn or affect another thread.
- Once Codex accepts the complete response, each button choice appears once as a 🔵 reply to its own question with the thread title and full option text. Only the chat where the button was tapped gets this reply. Free text remains visible as typed. A partial, rejected or stale response produces no confirmation of an accepted choice.

#### Rollback/Cleanup
- Disconnect the test bot. Stop the isolated CLI and discard the test home and uploaded test files.


### Feature: Telegram Rich Messages for final replies and history

#### Prerequisites
- Use an isolated `CODEX_HOME`, a test bot/chat or local Bot API fixture, and disposable PNG/JPEG/WebP files up to 10 MiB. Keep production credentials separate.
- Link one thread to two test chats. Keep a second thread unmapped. Use a uniquely named TestChat prompt for the browser check.

#### Steps
1. Produce an assistant reply with text, `![Screenshot](/absolute/path/screenshot.png)`, then more text and an ordinary HTTPS link. Repeat with an angle-bracket path containing spaces and parentheses, a file URL, and an HTTPS image.
2. Repeat as a progress message with progress enabled, then as a final response with progress disabled. Send duplicate completion events in the fixture.
3. Include literal image Markdown inside inline and fenced code, and in a user prompt forwarded from WebUI.
4. Test a missing file, an unsupported extension, a file larger than 10 MiB, a rejected photo upload, and an upload timeout. Change the thread mapping while an upload is pending.
5. In TestChat, inspect the actual assistant row: the image loads and the normal link has correct href, title and text. Save `output/playwright/testchat-telegram-images-cjs.png`.
6. With progress enabled, send a final reply containing two paragraphs separated by a local photo. Repeat with a table and 22,000 characters, then with over 32,768 characters. Select the thread again and request `/history`.
7. Configure the fixture to reject `sendRichMessage` with a Bot API 400 or 404. Repeat with a timeout, a 429, and a 500. Change the mapping during a rejection and verify the other recipient still gets the reply.
8. Select a thread with a multiline user message, two progress updates, a question with options and a final answer. Compare the preview on a phone with `/history` for the same thread.

#### Expected results
- One `sendRichMessage` contains the final text and photos in order. With progress enabled the title appears once above the post. Verify the photo caption, the matching media ID and multipart field, and the actual image bytes. HTTPS images are passed to Telegram without downloading them on the app server. Progress still uses regular messages.
- A 22,000-character answer fits in one post. Oversized posts and explicit format rejections use the previous text and photo flow. A timeout, 429 or 500 never causes a second send. A remapped recipient gets no fallback.
- Both history entry points send the same rich HTML preview with literal user text and image labels. Verify there are no repeated uploads, extra turns or new history reads.
- Check for one blank line after the history heading and between consecutive messages, including consecutive updates. No extra gap should appear between question options or after the last entry.
- One completed assistant item produces one delivery per mapped chat. Image bytes are loaded once for all recipients of that reply. User text and code examples remain literal.
- A definite photo rejection permits a document fallback; GIF/SVG use documents directly. A timeout/network ambiguity never triggers a second media upload. Missing/unusable images produce an explicit unavailable notice and do not suppress the rest of the text. A stale mapping cannot send a fallback or later parts into another thread.
- At most eight images are uploaded per reply, each at most 10 MiB. Excess image markup stays in the text. The cache exists only for that reply. Unmapped threads produce no Telegram traffic.
- WebUI image rendering and regular link href/title/text remain correct.

#### Rollback/Cleanup
Revert the rich-message change to restore separate text and photo messages. Stop fixture processes and discard only isolated test files/homes. No migration is required.

### Feature: Choose where to send the first Telegram message

#### Prerequisites
- Use a disposable Codex home, an existing named thread, a test default directory, two allowed senders and a Telegram test chat or Bot API fixture. Use a local scripted model for isolated checks. Keep production credentials separate.

#### Steps
1. Restart the bridge and app-server. Before opening the saved thread in a browser, send a unique text from Telegram. Check the destination menu and the thread count. Tap **Choose an existing thread**, select the named thread and tap again. Send a second prompt.
2. Restart and send a different text. Choose **Create a new thread**, then **Default folder**. Check the thread directory and turns. Repeat with a photo without a caption, a document with a caption and a voice note.
3. Restart, send a prompt, then send another before choosing. Try to choose as the second sender. Cancel as the first sender and try the old buttons. Repeat after ten minutes, a restart and an allowlist change.
4. Test an empty list and a failed list request. Repeat with a Russian Telegram client and an English one. With no pending message, verify normal /threads, /thread and /newthread behavior.

#### Expected results
- Until a choice is made, no thread, turn, download or dictation starts. Only the original sender in the same chat can act. A second prompt gets a reminder and does not overwrite the first.
- The existing thread receives the original input once and stays connected. Choosing a new thread creates exactly one in the displayed directory. No menu text is added to prompts. Captions, uncaptioned photos and voice notes behave as in a linked chat.
- Cancelled, expired, repeated and invalidated buttons cannot change a link or send a turn. An empty list still offers creation and cancellation. A list failure allows retry. The choice uses Russian for ru locales and English otherwise.

#### Rollback/Cleanup
- Stop the isolated processes and discard test homes and files. No persistent bindings or pending messages need migration.

### Feature: Shared WebUI and Telegram project selection

#### Prerequisites
Use a disposable home, a writable parent with two folders, two allowed Telegram senders and a test bot or Bot API fixture. Start with one non-archived thread and no saved roots. For isolated tests use a local model fixture and no production credentials.

#### Steps
1. Send a prompt without a linked thread. Choose **Create a new thread** and the project inferred from history. Tap again. Check the thread directory and the original prompt in WebUI.
2. In WebUI create a new local project. In Telegram send `/newthread`, cancel and send another prompt. Repeat and select the WebUI project. Send a follow-up and inspect the new thread.
3. Use `/newthread` and **Create a project**. Try `../other`, an existing name and a valid name with spaces. Change the parent to the other folder. Review the full path, try a stale button and a second sender, then confirm as the author. Check the folder and the WebUI sidebar before and after reload.
4. Repeat with a voice note as the initial unlinked message. Cancel during name entry and test expiration. Try changing the linked chat in WebUI while choosing. Remove a displayed project, then try selecting it. Check both English and Russian menus.
5. Check saved roots with duplicate names, labels, more than seven entries and a remote project. With no saved roots, check history pagination beyond 100 threads. Inspect the WebUI picker in both themes.

#### Expected results
- Both clients use the same local projects, order, suggested parent and folder validation. No remote project ID or projectless chat is offered as a local directory. Old projects remain visible after the first creation.
- Only a confirmed new project creates a directory. Cancellation preserves the previous link. No existing directory is overwritten. Failed and stale choices never silently start a thread in another directory.
- A command creates no turn. A pending prompt or recording goes to the chosen thread once. Neither names nor parent paths become user prompts.

#### Rollback/Cleanup
Stop the isolated processes and discard only the test home and test folders. Reverting the feature leaves ordinary WebUI projects and threads intact. No Telegram project store needs migration.

### Feature: optional spoken summaries of final replies

#### Prerequisites
Use a test bot, two trusted test chats, Node.js 22 or later with optional dependencies, and a ChatGPT account with Codex Realtime v3 and WebRTC access. Use harmless example text and an isolated project. Each spoken summary uses the Codex technical model and a realtime session. Use a test account with Spruce selected for the positive case.

#### Actions
1. Open a legacy Telegram configuration. Check that **Receive voice replies** is off. Send a prompt. Enable voice only, save, reload, and confirm the independent progress setting and allowed users are unchanged.
2. Link both chats to one thread. Ask for a Russian status report containing code, a link, an image, a pending check and a question. Test the normal rich reply and a simulated rejected rich post falling back to multiple text messages. Repeat in English.
3. Enable progress, ask for a progress update and an interactive question. Use the buttons and request history. During audio generation send another prompt, then switch one chat to a different thread. Try disabling voice during a recording.
4. Simulate a closed realtime session, silence, a truncated transcript and an ambiguous voice upload timeout. Replay a completed turn notification.
5. Request three different replies across two threads and reconnect between replies. Inspect the test WebRTC channel. Simulate a different selected voice, a rejected update, an acknowledgement for a different session and no acknowledgement. Keep the real account preferences unchanged.

#### Expected results
- Every new call requests Spruce (`orbit`) and waits for the matching `session.updated` before `appendSpeech`. Compare the speaker across all three notes. For each negative case the text remains available, no voice note is sent and no account settings are written.
- With voice enabled, confirmed final posts arrive immediately. Each linked chat receives a single playable Ogg Opus voice reply to its own post or final part, with no second alert sound. The summary preserves outstanding work and questions without reciting code or URLs. The original conversation contains no new summary prompts, answers or extra threads.
- Progress, button receipts, user prompts and history do not spawn voice replies. Changing a binding or disabling the setting prevents stale delivery. Voice failures never resend the text or block the next prompt.
- Check the setting on light and dark themes at 375×812, 768×1024 and desktop widths. The explanation and save button remain reachable.

#### Rollback/Cleanup
Disable voice, save and restore the initial progress setting. Disconnect the test bot. Discard only the isolated test configuration. Older versions ignore the optional `sendVoice` field.
