# Getting started

## Build the maintained source

Follow the [README source-build commands](../README.md#run-this-continuation). The supported delivery path for this continuation is a checkout of `Web-Usov/codexUI` plus its build output. For a reproducible installation, record `git rev-parse HEAD` and check out that reviewed commit before building. Do not substitute an inherited npm `@latest` and assume it has the same code.

Use the Node 22/pnpm 10 build environment from [Compatibility](compatibility.md). CodexUI looks for `codex` in PATH or `CODEXUI_CODEX_COMMAND`; startup can attempt to install a missing CLI. Installing `@openai/codex` separately makes the dependency explicit:

```bash
npm install -g @openai/codex
codex --version
pnpm run build
node dist-cli/index.js --no-tunnel --no-open
```

Launch from the intended default working directory. `CODEX_HOME` selects the Codex state directory and defaults to `~/.codex`. Existing Codex conversations in that home remain available. An empty isolated home has its own authorization and history.

## Accounts and providers

You can start without ChatGPT login. Select/configure a provider in Settings, or sign in with the account controls / `codex login` for the native Codex path. Missing auth can select the OpenCode Zen fallback, whose availability depends on its provider catalog. Native dictation and Realtime voice require the signed-in Codex account even when the main chat uses another provider.

## CLI behavior

| Option | Meaning |
| --- | --- |
| `--port 5900` | Requested production port; 5900 is the default. The CLI may fall back to another port if busy. |
| `--no-open` | Do not open a browser automatically. |
| `--password <pass>` / `--no-password` | Set a password or disable password handling. With neither, a password is generated. |
| `--tunnel` / `--no-tunnel` | Explicitly enable or disable cloudflared. Without either, the current CLI uses Tailscale IP detection to choose whether to enable it. |
| `--no-login` | Suppress the startup auth-bootstrap notice/path; normal startup already leaves interactive login to you. |
| `--memories` / `--no-memories` | Enable/disable Codex memories for spawned app-server processes. |
| `--sandbox-mode <mode>` | `read-only`, `workspace-write`, or `danger-full-access`. |
| `--approval-policy <policy>` | `untrusted`, `on-failure`, `on-request`, or `never`. |
| `--open-project <path>` | Register a project with an existing server; this action does not start a new service. |

Run `node dist-cli/index.js --help` for the complete executable interface. A generated password goes to `$CODEX_HOME/codexui-password`; startup prints only the path. Authentication allows direct localhost (matching localhost Host) and trusted Tailscale connections; other connections use the login cookie. Choose the exposure and auth options for your intended personal workspace. The server is a local-user application with filesystem and command access, not a hosted multi-tenant service.

Runtime defaults are `danger-full-access`, approval policy `never`, memories enabled. Override through CLI options or `CODEXUI_SANDBOX_MODE`, `CODEXUI_APPROVAL_POLICY`, `CODEXUI_MEMORIES`. The effective settings are printed at startup.

## Access from another device

The production server binds to `0.0.0.0`. Use its printed Network address for LAN access. Browser microphone and notification features require HTTPS or localhost; plain LAN HTTP is insufficient for those features.

For private HTTPS through Tailscale Serve, start the source build and configure Serve separately:

```bash
node dist-cli/index.js --no-tunnel --no-open --port 5900
tailscale serve --bg 5900
```

Open the HTTPS address reported by Tailscale. If the CLI had to choose another port, use that actual port. iPhone/iPad can use this URL in Safari and Add to Home Screen; behavior remains subject to browser permissions and platform limitations. Cloudflared is a separate optional access path and may need installation/network access.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Features in this README are missing | Verify checkout SHA and rebuild; an upstream npm package or old `dist/` may be running. |
| Port differs from your command | Read the CLI's actual port and update proxy/Serve configuration. |
| Dictation or notifications unavailable | Secure context, browser support, permissions and feature-specific auth. |
| Provider request fails | Preserve the upstream error and check provider/model compatibility and credentials. |
| Telegram stops recognizing its thread after restart | Select a destination again; settings persist, bindings are in memory. |
| Terminal unavailable | Check optional PTY packages and native support in [Compatibility](compatibility.md). |

Build output, source checkout and running service are distinct. See [Data and operations](operations.md) before updating a persistent installation.
