### Local message times

#### Prerequisites/Setup
Use TestChat with a stored conversation, a turn with only start/end times, and a turn without timestamps.

#### Steps
1. Send a message. Wait for a reply, reload and inspect both timestamps.
2. Hover a timestamp, switch language and theme, and inspect earlier turns on a narrow screen.
3. Compare the time to the stored event and local timezone.

#### Expected Results
Date and time remain visible beside actions. Hover reveals year, seconds and timezone. Only approximate turn boundaries have an ≈ prefix. Missing timestamps and tool rows do not show invented dates.

#### Rollback/Cleanup
Restore the original language and theme. Discard the test home.
