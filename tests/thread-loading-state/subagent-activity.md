### Subagent activity

#### Prerequisites
Use a test workspace with a parent conversation, an accessible child chat and an unrelated empty chat. Use a recorded or simulated app-server stream with `subAgentActivity` and `collabAgentToolCall` items. Include nested paths, a task prompt and a wait result. Use synthetic text only.

#### Steps and expected results
1. Open the empty chat. Verify there is no Subagents panel. Open the parent and expand Subagents by keyboard. Check the count, paths, indentation, latest reported states and the selected agent's model and effort when provided.
2. Deliver a completed spawn call with a running receiver. Expect Running. Replay the same call and verify one entry. Deliver a wait for two receivers with separate success and error messages. Expand each row and verify messages belong to the correct agent and HTML is displayed as text.
3. Deliver a started activity, then an interruption in the same thread. Check the label changes. Deliver activity to another thread. Check that the open panel does not change. Use Open chat and browser Back. Check the selection resets.
4. Reload the parent, then load earlier turns. Check that the panel shows activities in loaded history without duplicates. A start without a later state should say Started. Verify expanding the panel issues no child thread reads.
5. Check light and dark themes at 1366×900, 768×1024 and 375×812. Long prompts should wrap and the list should scroll within the panel.

#### Cleanup
Close the test chats and discard the synthetic test workspace.
