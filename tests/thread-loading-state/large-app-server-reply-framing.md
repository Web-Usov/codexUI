### Large app-server replies do not repeatedly scan partial JSON lines

#### Prerequisites/Setup
- Use an isolated Codex home and a patched server. Import a disposable thread with a large history, or run the synthetic regression test below without a Codex home.

#### Steps
1. Run `pnpm exec vitest run src/server/jsonRpcLineReader.test.ts` to test framing of a large response across many chunks.
2. In an isolated deployment, open the large-history thread. While it loads, open the server home page in another tab and check that other requests can still get responses. Verify the history and subsequent live updates appear.

#### Expected Results
- The test assembles the large frame only after its newline, and reads the next frame correctly.
- The long CPU stall from repeatedly scanning an unfinished JSON line does not recur. One very large reply can still take time to join and parse.

#### Rollback/Cleanup
- Stop the isolated server and discard its test home. No production sessions or settings are needed.
