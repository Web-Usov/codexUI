# Development

Use [Web-Usov/codexUI](https://github.com/Web-Usov/codexUI) for branches and pull requests. Read [AGENTS.md](../AGENTS.md) for the complete Git, browser, performance and verification rules. The source-build steps are in [Getting started](getting-started.md).

## Environment and commands

Node 22 and pnpm 10 match CI. In side worktrees, reuse a compatible existing `node_modules` tree rather than forcing a fresh install or replacing shared dependencies.

```bash
pnpm run dev --host 127.0.0.1 --port 4173
pnpm run test:unit
pnpm exec vue-tsc --noEmit
pnpm run build
```

Pass Vite flags directly to the dev wrapper, without an extra `--`. On desktop it starts Vite with bridge middleware; Android/Termux takes the CLI fallback path. Production CLI is `node dist-cli/index.js`; `pnpm run preview` alone is not the full Express/app-server runtime.

Use a new empty CODEX_HOME for isolated runtime tests; do not copy live OAuth sessions or bot credentials into fixtures. The bridge may spawn Codex lazily when requested. A documentation fixture can intercept all backend requests to render the real frontend without sending turns to a real account.

## Verification

CI runs `test:unit` and `build` on pull requests and main. The build performs Vue/TypeScript checking, Vite frontend compilation and tsup CLI bundling. Unit tests use Vitest with a Node environment; their coverage differs from browser and external integration acceptance.

Use [tests.md](../tests.md) as the manual test index. Update only the affected domain scenario, keeping setup, exact actions, expectations and cleanup. Preserve explicitly marked historical/legacy scenarios. Record the tested SHA, environment, commands, actual failures and pending external checks; do not infer acceptance from the existence of a checklist.

For package/runtime/module-loading changes, build first and smoke-test the public executable. The package is ESM and exposes CLI binaries rather than a CommonJS library export. A CJS launcher can exercise that public entry without starting services:

```bash
node -e "process.argv = ['node', 'codexui', '--help']; import('./dist-cli/index.js').catch(error => { console.error(error); process.exitCode = 1 })"
```

Expected: `codexui` CLI help with its public options and exit 0. This verifies executable module loading, not model/auth/provider functionality.

For provider/auth/startup/send-path changes, use the packaged Docker matrix in AGENTS.md. For endpoint-only checks, use its faster Docker workflow. Documentation changes do not require a provider matrix if no runtime behavior changed.

## Browser and performance checks

Use browser automation only when requested or required by AGENTS.md for the changed flow. Verify light and dark themes; responsive changes also need 375×812 and 768×1024. Prefer Browser Use; use Playwright CJS when interception/page-state control is needed or the bridge is unavailable. Keep screenshot evidence in `output/playwright/`. [Documentation screenshots](screenshots/README.md) identify their fixture and reproduction command.

Port 4173 is disposable verification infrastructure: inspect its listener and cwd before use, and restart only a stale 4173 process. Never restart the persistent tmux-managed 5173 server without an explicit request.

For behavior/performance changes, inspect duplicate requests, blocking work, payload size, fanout and cache invalidation. The standard helpers are:

```bash
PROFILE_BASE_URL=http://127.0.0.1:4173 PROFILE_WAIT_MS=7000 pnpm run profile:browser
PROFILE_BASE_URL=http://127.0.0.1:4173 PROFILE_ROUTE='#/thread/<thread-id>' PROFILE_WAIT_MS=7000 pnpm run profile:browser
```

`pnpm run profile:thread` has a repository-specific default thread; override the route for your own isolated thread. Inspect `duplicateCounts`, warnings, API KB and slowest requests; reject reports from failed boot, indefinite Loading threads or zero traffic. Documentation-only changes need no runtime performance claim.

## Product and implementation references

- [PROJECT_SPEC](../PROJECT_SPEC.md): component responsibilities, state and queue contracts.
- [ProxySpec](../ProxySpec.md) and [Zen routing](../wiki/zen-hybrid-routing.md): provider adapters.
- [Compatibility](compatibility.md): generated protocol snapshot versus feature requirements.
- [Wiki index](../llm-wiki/wiki/index.md): source-backed topic notes. Raw material is immutable; Git history is the chronological record.
- [Publishing](publishing.md): source delivery and separate release/publication checks.
