# CodexUI documentation and source provenance

## Prerequisites / setup

Use the reviewed checkout with compatible dependencies and an isolated empty CODEX_HOME. Inspect the port 4173 listener/cwd as described in AGENTS.md and start this checkout's dev server there. No real bot credentials or account state are needed for the screenshot fixture. Install the Playwright browser or set `DOCS_CHROMIUM_EXECUTABLE` to an available compatible binary.

## Exact actions

1. Read README and follow its source-build instructions in a disposable checkout. Run `node dist-cli/index.js --help`; verify default port 5900 and public options. Compare package repository/homepage/bugs and visible CLI/console links with Web-Usov/codexUI.
2. Follow README's relative links to Getting started, Chat, Models, Telegram, Interface, Compatibility, Operations, Development, Publishing, PROJECT_SPEC, ProxySpec and the Wiki index. Check that the inherited npm names are identified as predecessor packages rather than the maintained installation path.
3. Run `node scripts/capture-docs-screenshots.cjs` against `http://127.0.0.1:4173`. Inspect `output/playwright/docs/report.json` and the matching PNGs. For refreshing the committed images, rerun with `--update-docs` and review the resulting binary diff.
4. Open `/docs/index.html` in 1366×900, 375×812 and 768×1024, each in light/dark system appearance. Check the actual installation section and product heading; verify no horizontal overflow or white cards on a dark page. Follow its legacy link and confirm AnyClaw material is clearly historical.
5. Inspect current source/guide contracts: queue missing/stale revision 428/412; recovery copy per-tab sessionStorage; versions preserve source history and do not roll back files; generated schemas are a dated snapshot rather than universal CLI compatibility.
6. Check that manual/fixture screenshots are not presented as live model, real-phone Telegram or deployment acceptance. Review Publishing for separate source/GitHub/npm identities.

## Expected results

- Source instructions obtain the maintained repository; metadata and descriptions point to it without changing package aliases or storage identities.
- Guides and Wiki links resolve, implemented features are not listed as unimplemented, and Telegram detail remains available.
- Screenshot fixture reports PASS with actual backend fixture traffic, no real turn submissions, no browser/fixture errors and 18 captures across the viewport/theme matrix.
- The current homepage describes CodexUI; the inherited AnyClaw page remains available as legacy material.
- Documentation reflects the actual protocol/status/storage behavior and states feature-specific dependencies and validation limits.

## Rollback / cleanup

Close browser contexts. Remove only the disposable documentation CODEX_HOME if no longer used. Keep 4173 running unless instructed to stop it; never stop the persistent 5173 server. Do not remove live Codex data or overwrite shared dependencies. Revert screenshot/document changes if the refresh is rejected; no npm publication or service deployment is part of this check.
