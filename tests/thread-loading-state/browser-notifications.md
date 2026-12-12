### Browser notifications for background chats

#### Prerequisites
Use a regular browser profile on HTTPS or localhost with two chats A and B. Use a production build with the service worker active for multi-tab checks. Allow system notifications and sound. Keep the app open.

#### Steps and expected results
1. With fresh site preferences, finish a reply in A while viewing B. Expect no permission prompt or notification.
2. Open Settings → Notifications. Verify that Play sound is hidden while notifications are off. Deny permission and verify the blocked message. Reset site permission, reload, enable and allow. Expect an unchecked Play sound checkbox nested inside Notifications.
3. Finish a turn in the focused chat. Expect no alert. Switch to another browser tab and finish another turn in that chat. Expect a silent “Codex reply ready” without chat content. Click it to focus the app and return to the correct chat.
4. Check Play sound. Reload and verify the switch and checkbox stay on. While viewing B, trigger an approval and a question in A. Expect distinct notifications without commands or prompts. Sound depends on browser and OS settings. Clicking a notification must never answer or approve a request.
5. Open two app tabs, focus A, and finish a reply in A. Expect no notification. Focus an unrelated site and finish another reply in A. Expect one notification. Interrupted and failed turns must not be announced as ready.
6. Verify both themes. Disable notifications, reload and repeat step 1. Close all app tabs and verify no new notifications are generated.

#### Cleanup
Dismiss test notifications, restore the original site permission and preferences, and close test chats.
