### Automatic chat titles

#### Prerequisites/Setup
Use an isolated TestChat project with a writable title cache.

#### Steps
1. Create a chat with `Привет! Давай исправим **Markdown** в чате. Ещё вопрос.`
2. Check the sidebar and refresh after the first turn.
3. Rename the chat manually, send a second message, then refresh.
4. Start a file-only chat and inspect the sidebar.

#### Expected Results
The first title is `Исправим Markdown в чате`. The manual name survives the second turn and refresh. The other chat uses a file label, without its directory. No extra model turn is sent.

#### Rollback/Cleanup
Archive the test threads or discard the test home.
