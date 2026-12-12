### Feature: Per-thread model selection

#### Prerequisites
- App is running from this repository against a Codex app-server that supports thread-scoped model persistence.
- At least two selectable models are available in the composer model picker.
- At least one existing thread is available, or you can create one during the test.

#### Steps
1. On the new-thread screen, choose model `A` in the composer.
2. Send a message to create a new thread.
3. In that thread, switch the composer model to model `B`.
4. Send another message in the same thread so the thread persists model `B`.
5. Create or open a different thread and set its model to model `A`.
6. Switch back and forth between the two threads.
7. Refresh the browser while one of the threads is selected.
8. Re-open both threads again after the refresh.
9. While thread `A` is selected, use the sidebar thread menu to fork thread `B`.
10. Open the forked thread and confirm the composer model matches thread `B`, not the currently selected thread.
11. Restart the app-server or otherwise force a model-list refresh that does not include one thread’s persisted model, then switch back to that thread.
12. Delete one of the test threads you changed, refresh the thread list, and continue switching between the remaining thread and the new-thread screen.

#### Expected Results
- Each thread restores its own last selected model when you switch threads.
- The new-thread screen keeps its own draft model selection instead of inheriting the last opened thread.
- After browser refresh, reopening a thread restores the model persisted for that thread.
- Forked or newly created threads keep the resolved model returned by Codex, including fallback to the supported default model when needed.
- Forking a nonselected thread from the sidebar uses that source thread’s persisted model.
- If the selected thread’s persisted model is not returned in the latest model list, the composer still shows that model as the active selection instead of falling back to the placeholder label.
- Removing a thread prunes its saved per-thread model state, and model selection continues to update normally for the remaining threads without runtime errors.

#### Rollback/Cleanup
- Reset each tested thread back to its original model selection if you changed an existing conversation for the test.

### Thinking levels advertised by each model

#### Prerequisites
Use a disposable test session with an isolated Codex home. Provide a model catalog where A supports `medium`, `xhigh`, `max`, `ultra`, `persistent` and `future-mode`. Give B only `low` and `medium`, with default `low`. Provide a second provider with the same model ID as A and no effort metadata. Record the test server's RPC calls.

#### Steps and expected results
1. Open a new chat in light mode. Select A and open Thinking. Confirm each advertised level appears exactly once, in catalog order. Choose Persistent and start a turn. Both `effort` and `collaborationMode.settings.reasoning_effort` in `turn/start` must be `persistent`.
2. While the turn runs, choose Ultra and queue another message. Switch to Medium and reload the page. The current choice must still be Medium. When the first turn finishes, confirm the queued turn uses A and `ultra` in both fields.
3. Choose Max, open a different chat and reopen the first chat. Confirm Max survives a refresh even with a different default in `config/read`. Switch to B. Only Low and Medium should appear, with Low selected. Switch back to A and confirm Max returns.
4. Repeat the picker check in dark mode. On the new-chat screen choose Persistent for A, then switch to the second provider. Confirm only the legacy options through Extra high are offered. Return to the first provider and verify Persistent is restored.
5. Check the RPC log. Changing Thinking or switching models within the loaded catalog must not request the model list again.

#### Cleanup
Stop any pending test turns, clear remaining test messages from the queue, and discard the isolated session.
