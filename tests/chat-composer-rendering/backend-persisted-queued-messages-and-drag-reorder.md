### Backend-persisted queued messages and drag reorder

#### Feature/Change Name
Queued messages are saved through the backend, survive page refresh, and can be reordered by dragging a queued row before another queued row.

#### Prerequisites/Setup
1. Dev server running (`pnpm run dev`)
2. Open a thread where a turn is actively running
3. Queue at least three messages while the turn is running
4. Light theme and dark theme both available from the appearance switcher

#### Steps
1. In light theme, confirm each queued row has a drag handle at the start of the row
2. Refresh the page and reopen the same thread
3. Confirm all queued rows are still visible in the same order
4. Drag the third queued message onto the first queued message
5. Confirm the third message moves to the first position and the remaining queued messages keep their relative order
6. Refresh again and confirm the reordered queue order is preserved
7. Let the active turn finish and confirm the next sent queued message is the first reordered item
8. Queue at least two more messages, switch to dark theme, and repeat the drag reorder check

#### Expected Results
- Queued rows survive a page refresh because they are restored from backend state
- Dragging a queued row onto another queued row immediately reorders the queue
- The reordered queue order survives page refresh
- The reordered queue order controls which message sends next after the active turn finishes
- Edit, Steer, and Delete actions still operate on the correct queued row after reordering
- Drag handle, hover/drop target, and row text remain readable in both light theme and dark theme

#### Rollback/Cleanup
- Delete any queued test messages that should not be sent

---

### Queue recovery after restart and failed reads

#### Prerequisites/Setup
Use disposable test chats with long running turns, one outside the first page of the sidebar. Enable Preserve log in browser Network tools and filter for `thread-queue-state`.

#### Steps
1. Queue two distinct prompts in each test chat. Confirm successful PUT responses and refresh the page.
2. Use Refresh accounts, return to the same chats and inspect the queue GET and PUT requests.
3. Block the queue endpoint, reload the page and attempt to queue a third prompt while the turn is still running.
4. Unblock the endpoint and retry adding the third prompt. Reload, reorder two messages and delete one. Reload again.
5. In a separate test, delay a GET triggered by a turn event, delete a queued prompt, then release the older GET.

#### Expected results
- Reloading and refreshing accounts restore queues without sending an empty PUT. The first page of chats does not determine which queues survive.
- If the initial GET fails, enqueueing retries the GET. A second failure displays an error and sends no PUT. After recovery the new message is appended once and the other chat is preserved.
- Reordering and explicit deletion persist after refresh. A late GET cannot restore a deleted prompt.

#### Rollback/Cleanup
Disable request blocking and throttling. Delete remaining test messages from both queues before the active turns finish, or allow the test queues to drain.

### Confirm removal before editing or steering a queued message

#### Prerequisites/Setup
Use disposable running threads and a transport stub that can independently delay or reject queue PUT and `turn/start`. Include an attachment in the queued message.

#### Steps
1. Reject the queue PUT, click Edit, then repeat with Steer.
2. Allow the PUT but delay it. Click Edit and type a new draft before the response arrives.
3. Repeat with Steer and switch to another thread before the response arrives.
4. Allow the PUT and return a `turn/start` result without a turn ID.
5. Return a valid turn ID while blocking the subsequent history read. Refresh the page.
6. Repeat in both themes.

#### Expected results
- Failed PUT leaves the original message in the queue. No steer RPC or duplicate editor copy appears.
- A successful removal followed by navigation, newer input or an unconfirmed turn leaves a recoverable copy only in the original thread. Restore requires a free input field.
- A confirmed turn clears its recovery copy even when the history read stalls.

#### Rollback/Cleanup
Disable transport overrides, discard recovery copies, clear drafts and remove disposable queue entries.

### Queue controls on narrow screens

Open a disposable chat with a pending message at 375×812 and 768×1024 in light and dark themes. Check that the preview, drag handle and actions remain legible without horizontal scrolling and that the queue matches the composer background. Remove the test message and restore the original theme.

### Concurrent queue edits

Use two freshly loaded tabs in a disposable project with a long running turn. Queue one prompt in each tab without refreshing. Verify the second stale PUT returns 412, the first message survives, the stale tab refreshes and offers the unconfirmed text for manual recovery. A pre-upgrade tab without If-Match receives 428 and must reload. Discard the test copy and remove the queued prompt before ending the test turn.
