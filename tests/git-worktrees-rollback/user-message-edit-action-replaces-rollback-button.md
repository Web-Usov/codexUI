### Edit a completed prompt as a new version

#### Prerequisites
Use a disposable project and an app server with experimental thread/fork beforeTurnId support. Prepare two completed turns and an unsent draft. Include a file in the second turn and record the file contents.

#### Steps and expected results
1. Click Edit message under the second prompt, change its text and press Escape. Verify the source conversation, files and draft are unchanged. No request should have been sent.
2. Repeat and select Send as new version. Expect exactly one thread/fork with beforeTurnId, followed by one turn/start in a new chat. The new chat keeps only the first turn and the edited exchange. Its model, effort, mode and attachments match the selection. Neither thread/rollback nor rollback-files should run.
3. Reload and use the version arrows to switch back and forth. The original conversation still has both prompts and its own draft. Only the version links are browser-local. The branches share a working directory.
4. Repeat for the first prompt. The new thread starts with the edited prompt. Confirm that the explicit file Undo action remains separate.
5. Reject the fork or return a copy containing the edited turn. Verify the editor stays open with the typed text and no turn starts. Navigate away during a slow fork and verify the replacement is never sent to another thread.
6. Simulate a failed turn/start in the new chat. Reload and restore the pending copy manually. Check light and dark themes at desktop and mobile widths.

#### Cleanup
Archive the test threads, discard test drafts and remove the disposable browser profile.
