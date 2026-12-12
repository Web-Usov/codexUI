### Composer controls stay editable during responses

#### Feature/Change Name
Model, skill, thinking, and plan controls remain usable while a thread turn is in progress.

#### Prerequisites/Setup
1. Dev server running (`pnpm run dev`)
2. A thread that can produce a long enough response to interact with the composer while the assistant is responding
3. At least one installed skill or saved prompt
4. Light theme and dark theme are available from the appearance switcher

#### Steps
1. In light theme, send a message that starts an assistant response.
2. While the response is still streaming, type a follow-up draft in the composer.
3. Open the model dropdown and select a different model.
4. Open the skills dropdown and select a skill or saved prompt.
5. Open the thinking dropdown and select a different value.
6. Open the attachment menu and toggle plan mode.
7. Verify the stop button and send/queue behavior still match the in-progress turn state.
8. Switch to dark theme and repeat steps 1 through 7.

#### Expected Results
- The message textarea remains editable while the assistant is responding.
- Model, skills, thinking, and plan controls are not disabled during the in-progress response.
- Selected controls update the composer state for the next submitted or queued message.
- Stop remains available while no draft content is present, and the submit button switches to the configured steer/queue behavior when draft content exists.
- Light-theme and dark-theme controls remain readable and do not overlap.

#### Rollback/Cleanup
- Remove any disposable queued messages or test skill selections from the thread.

### Manual recovery after an unconfirmed submission

#### Prerequisites/Setup
Use an isolated test project with a disposable existing chat, one skill, a local image, a text file and a test transport that can delay or reject individual RPC calls. Run in light and dark themes.

#### Steps
1. Reject `thread/start` on a new chat. Submit a unique prompt with the image, file and skill.
2. Select **Restore draft**, allow `thread/start`, and reject the first `turn/start` after opening the created chat.
3. Refresh the created chat. Restore the prompt again and send with a successful `turn/start`.
4. On an existing chat, delay a new submission, type a different draft and reject the delayed submission. Switch threads and return, then refresh.
5. Empty the field, restore the failed prompt and check its contents. Repeat the failure and choose **Discard copy**.
6. Queue a prompt while another turn runs. Allow the queue save and reload the page.

#### Expected Results
- Each unconfirmed submission offers a manual recovery in the originating or newly created chat. There is no automatic replay or left-over optimistic user row after rejection.
- Restore stays disabled while newer input is present. The newer draft survives refresh independently.
- Restoration includes the original text, image, file and skill. Acknowledged, discarded and successfully queued submissions do not reappear as failed sends.
- Both themes show readable recovery controls.

#### Rollback/Cleanup
Remove transport overrides, discard remaining test copies, clear test drafts and remove disposable queue entries.
