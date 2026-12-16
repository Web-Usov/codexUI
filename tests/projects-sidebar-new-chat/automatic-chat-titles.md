### Automatic chat titles and model for technical requests

#### Prerequisites/Setup
Use an isolated `CODEX_HOME`, a configured provider, and two available models. The default technical model is **Same as chat**. Tests with a local Responses fixture verify transport and state, not the quality of a real model's titles.

#### Steps
1. Open Settings → Model for technical requests. Select a smaller available model, reload, and reopen Settings. Check both light and dark themes, including the open searchable picker.
2. Create a chat with `Привет! Давай исправим Markdown в чате. Ещё вопрос.` Check the temporary title, then wait for the generated name. Refresh again.
3. Rename a new chat manually while its title is being generated. Wait, send another message, and refresh.
4. Create an English chat. Then create a file-only chat. Create a new chat through Telegram as well.
5. Switch provider, select a different technical model, and switch back. Restore **Same as chat** and start another chat.
6. In an isolated fixture, delay or reject the technical request; complete the normal response. Submit more than nine new chats while generation is delayed.

#### Expected Results
- The selected model persists on the server per provider and applies to both clients. The picker uses the existing model catalog. Its trigger, menu, and search input follow the theme.
- The first accepted text prompt starts one background title task. It uses the chosen model, or the chat model when unset. A concise name in the prompt's language replaces the temporary title and survives refresh. No technical text appears in chat history or Telegram messages.
- The main response does not wait for title generation. The original conversation still has only its original user turn. Manual names survive completion, later turns and refresh. Existing/resumed chats are not renamed automatically.
- File-only chats keep their filename fallback. Attachment paths are excluded from the separate title prompt. An English prompt produces an English title.
- A failure or 45-second timeout keeps the fallback and disposes the isolated worker. At most one title worker runs and eight tasks wait; excess tasks keep their fallback. There is no polling or automatic retry for generation.

#### Rollback/Cleanup
Restore **Same as chat** or remove only the isolated `technical-models.json`. Archive test chats and discard the isolated home. Revert the feature commit to disable generation; previously saved names remain ordinary thread names.
