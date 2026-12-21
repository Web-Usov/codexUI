# Sandbox file links in saved and live messages

## Prerequisites / setup

Use the reviewed checkout, compatible dependencies and an isolated empty CODEX_HOME with no production credentials. Follow AGENTS.md to inspect/restart only the disposable 4173 listener from this checkout. Browser Use cannot supply this test's intercepted RPC/model; use the Playwright CJS fixture below. Install its browser or set `DOCS_CHROMIUM_EXECUTABLE` to a compatible Chromium executable.

## Exact actions

1. Run `node scripts/testchat-sandbox-links.cjs` with `http://127.0.0.1:4173` serving this checkout.
2. The script opens a TestChat conversation, types a unique `TESTCHAT_SANDBOX_...` marker together with representative Markdown into the composer and submits it once per theme. The synthetic model replies with Markdown links including the reported `[Скачать Uhome-PC.ps1](sandbox:/...)` form.
3. Inspect the actual assistant message row in light and dark themes at 1366×900. Check plain Markdown, an ordered-list link, bold-wrapped link, a backticked label, a bare sandbox URL, existing absolute/file:// links, HTTPS and a child-chat deep link.
4. Check `hrefOk`, `titleOk` and `textOk` in `output/playwright/testchat-sandbox-links-report.json`. Fetch each synthetic linked file through the real local-browse endpoint and check its marker. Verify the sandbox image loads through the real local-image endpoint.
5. Reload the page and verify the previously stored assistant link remains clickable without resubmitting the request. Inspect `output/playwright/testchat-sandbox-links-light-cjs.png` and `testchat-sandbox-links-dark-cjs.png`.

## Expected results

- Markdown syntax is rendered as anchors, preserving authored labels and the correct local path in title. The sandbox scheme is not sent to the browser as an unsupported protocol.
- Spaces, Cyrillic and encoded filename characters survive. Literal `#` and `?` in a filename are encoded in the browse URL rather than becoming fragments/query parameters.
- Local file requests return HTTP 200 with the exact synthetic marker; the image has a nonzero natural width. Existing HTTP/file/deep links retain their behavior.
- The unique prompt is submitted once per theme, and saved history renders correctly after refresh. There are no fixture/page errors. This verifies frontend rendering and actual local file serving, not live model or Telegram behavior.

## Rollback / cleanup

Close browser contexts. Remove only the task-owned `/tmp/codexui-sandbox-link-test` fixture after its verification server is no longer needed. Leave 4173 running unless instructed to stop it; do not touch 5173, production credentials, real conversations or the user's referenced script. Revert the scoped parser/normalizer change if rejected.
