# Documentation screenshots

The images here render the actual current frontend with synthetic documentation fixtures. They contain no private conversations, credentials or copied OAuth state. They illustrate UI, not real provider, Telegram or production acceptance.

## Reproduce

If the required browser is absent, use `pnpm exec playwright install chromium`, or set `DOCS_CHROMIUM_EXECUTABLE` to an existing compatible Chromium binary. The report records its actual version.

From the reviewed checkout with compatible dependencies, inspect the listener/cwd on port 4173 as required by AGENTS.md. Start the server from this checkout with an empty isolated CODEX_HOME, without Telegram credentials, then run:

```bash
node scripts/capture-docs-screenshots.cjs --update-docs
```

The script uses `http://127.0.0.1:4173`, intercepts backend HTTP/WebSocket requests and seeds only synthetic browser state. It never submits a real model turn. Browser Use cannot supply this fixture's request interception; the script uses Playwright CJS. `--update-docs` copies reviewed capture files to this directory; without it, artifacts remain under `output/playwright/docs/`.

Captures cover the chat and Skills surfaces in light/dark themes, with 1366×900 desktop, 375×812 phone and 768×1024 tablet checks. The documentation homepage is checked separately in the same viewport/theme matrix. The script waits before final screenshots and records URLs, dimensions, assertions, API fixture traffic and browser errors in `output/playwright/docs/report.json`.

`chat.png` / `chat-dark.png` are desktop; `chat-mobile.png` / `chat-mobile-dark.png` are phone. `skills-hub.png` / `skills-hub-dark.png` and their mobile counterparts show Skills. Additional tablet and homepage evidence stays in output. The original AnyClaw page is preserved under `docs/legacy/` and is not the current product screenshot source.
