# Provider proxy contract

CodexUI presents local Responses-compatible endpoints to Codex app-server while routing to native Responses or Chat Completions upstreams. User configuration is described in [Models and providers](docs/models-and-providers.md). This is an implementation contract; provider/model access still needs live acceptance.

## Routes and runtime configuration

| Provider | Local route | Upstream |
| --- | --- | --- |
| OpenRouter | `/codex-api/openrouter-proxy/v1/responses` | `https://openrouter.ai/api/v1/responses` or `/chat/completions` |
| OpenCode Zen | `/codex-api/zen-proxy/v1/responses` | `https://opencode.ai/zen/v1/responses` or `/chat/completions`, selected per model |
| Custom | `/codex-api/custom-proxy/v1/responses` | `<baseUrl>/responses` or `<baseUrl>/chat/completions` |

The app passes local provider base URL and `wire_api="responses"` to the Codex child using runtime `-c` configuration when the port is known. Local placeholder bearer tokens are not the upstream key. Provider configuration/keys are read from `$CODEX_HOME/webui-free-mode.json`. Runtime provider flags avoid rewriting the user's normal Codex config for this local path.

For Custom/OpenRouter, saved `wireApi: 'responses' | 'chat'` selects a requested upstream format, subject to wrapper behavior. Zen's saved/caller wireApi is retained for compatibility; actual dispatch uses the requested model's catalog metadata. Never change a global Codex wire API when a Zen model is selected.

## Shared adapter flow

`handleUnifiedResponsesProxyRequest`:

1. Checks wrapper-specific key requirements and reads the incoming Responses request.
2. Resolves the wire API, then applies provider request preparation/tool normalization.
3. Chooses the upstream route, including an explicitly enabled wrapper tool fallback.
4. Converts to Chat payload where needed, or sanitizes native Responses payload.
5. Applies supported custom request overrides after conversion/sanitization.
6. Adds wrapper headers plus common content/auth headers and performs the upstream request.
7. Streams native Responses or translates the Chat result/stream back into Responses semantics.

## Responses → Chat

| Input | Result |
| --- | --- |
| `instructions` and input `system`/`developer` message text | One leading `system` message, joined in encountered order with blank lines. |
| String input / user or assistant message | Corresponding conversation message; supported content conversion preserves text/images. |
| `function_call` | Assistant tool call with stable call ID/name/arguments. |
| `function_call_output` / supported tool output | Tool message matching the call ID. |
| `max_output_tokens` | `max_tokens`. |
| `temperature`, `top_p` | Corresponding sampling fields. |
| Function tools/tool choice | Chat function-tool schema and choice. |

System normalization allows strict Chat providers such as Qwen to accept Codex history with multiple instruction sources. It does not inject a new application prompt or discard the non-system conversation order. Readable reasoning summaries are replayed as supported `reasoning_content`; encrypted/private provider reasoning is not made portable across API families.

Standard Chat conversion handles executable function tools. Unsupported hosted/custom tools require wrapper support; dropping or rejecting a tool depends on the wrapper, not on a claim that every tool works everywhere.

## Custom endpoint overrides and session identity

`requestOverrides` must be a JSON object; the UI validates it and stores it with provider state. Values are applied after conversion, so the same override can affect either upstream format. Keys `model`, `input`, `messages`, `instructions`, `tools`, `tool_choice` and `stream` are reserved and ignored in overrides. Other keys still need upstream support.

Example for an endpoint supporting these fields:

```json
{"temperature": 0.2, "reasoning_effort": "none"}
```

Custom wrapper headers derive from Codex `thread-id`, falling back to `session-id`. A valid value matches `[A-Za-z0-9._:-]{1,128}` and is forwarded as both `session-id` and `x-opencode-claude-session`. Missing/malformed values omit these added headers. This keeps independent threads from colliding on an identical initial AGENTS.md preamble in session-aware upstreams. These are session identifiers, not credentials.

## Wrapper differences

### OpenRouter

When configured for Chat but a request has tools/tool outputs, OpenRouter's wrapper may choose Responses via `allowToolFallbackToResponses`. Responses tools are filtered to `function`, `openrouter:datetime`, `openrouter:image_generation`, `openrouter:experimental__search_models` and `openrouter:web_search`. If none remain, tools and tool_choice are removed. A Chat UI selection therefore does not promise that every tool turn uses upstream Chat.

### OpenCode Zen

[Zen hybrid routing](wiki/zen-hybrid-routing.md) is the authoritative detailed contract. The wrapper infers route from the shared model catalog, prepares executable/namespace tool aliases and uses `responsesPayloadFormat: 'raw'`. It does **not** send a Chat-shaped body to the native Responses endpoint.

Catalog policy: five-minute cache, concurrent load coalescing, 30-second failure backoff, last-known-good expiry after 24 hours, at most eight credential cache entries. Keyless discovery uses zero input/output prices. Unknown API routes, missing tool capability and incompatible content/response IDs are rejected; there is no speculative second-protocol retry after a failed/partial response.

Required bash/read admission tools alias real executable shell functions, not dummy tools. Namespace aliases are restored in upstream events. Native Responses reasoning remains native; Chat receives portable readable history. The upstream capability check determines image support. Hosted search/image generation are disabled in Zen runtime configuration; other unsupported tools fail explicitly.

### Custom

The wrapper joins endpoint suffixes to the configured base URL, forwards valid session identity, applies overrides and does not use OpenRouter's tool fallback/sanitizer. The endpoint must be OpenAI-compatible; custom protocols need a separate adapter. Provider model names are not filtered simply because they use aliases such as `auto-*`.

## Chat → Responses and streaming

Assistant text becomes Responses message/output_text; tool calls become function_call items with stable `call_id`, names and arguments. Usage maps prompt/completion/total tokens to input/output/total. Responses requests can receive synthetic SSE completion when the upstream Chat result is buffered.

For the shared adapter without tool-stream support, tool-capable Chat requests use non-streaming upstream completion to obtain complete calls; plain Chat text can be translated as a stream. Zen opts into `streamToolCalls`, using `chatResponsesStream.ts` to translate text, reasoning, function arguments, completion state and usage. Native Responses streams pass through, with wrapper alias restoration as required.

The Zen streaming contract bounds translated data to 32 MiB and individual event frames to 4 MiB. Truncated streams fail rather than advertise successful completion. Do not generalize these bounds or tool-stream behavior to every wrapper without reading its options.

## Errors and diagnostics

Missing required keys return the wrapper's local 401. Zen can allow keyless models. Upstream JSON errors/statuses are forwarded where possible; non-JSON failures are wrapped with a bounded response prefix. Transport failures become proxy errors. An upstream-header hook failure produces local 500. Avoid replacing provider failures with unrelated account-refresh messages.

`CODEXUI_PROXY_DEBUG=1` is an existing development facility and can log upstream request/response payloads. Treat such output as sensitive; it is not a redacted production diagnostic interface. Do not include real credentials or private prompts in shared logs.

## Verification and remaining scope

Existing automated coverage includes system-message normalization, reasoning round trips, request overrides in both formats, session header separation, Zen model routing/tool aliases and streaming translation. See `src/server/unifiedResponsesProxy*.test.ts`, `customEndpointProxy.test.ts`, `zenProxy.test.ts`, `zenModelCatalog.test.ts` and `chatResponsesStream.test.ts`.

Manual scenarios are indexed in [Providers and models](tests/providers-models/index.md). Behavioral changes to providers/auth/startup/send handling require the packaged Docker workflow in [AGENTS.md](AGENTS.md), plus the affected focused tests and build. Preserve the distinction between mocked upstream success and a live provider/tool completion.

Remaining compatibility work is feature/provider-specific: test real model access, tool execution, attachments, auth/rate limits and errors for the target environment. Do not treat the former generic TODO list as evidence that already implemented tests/streaming are absent or that every provider matrix is complete.

## Code map

- Shared adapter and message conversion: `src/server/unifiedResponsesProxy.ts`.
- Tool-capable translated streams: `src/server/chatResponsesStream.ts`.
- Wrappers: `openRouterProxy.ts`, `zenProxy.ts`, `customEndpointProxy.ts`.
- Zen catalog/aliases: `zenModelCatalog.ts`, `zenToolAliases.ts`.
- Runtime provider state/config: `freeMode.ts`, `codexAppServerBridge.ts`.
- User settings/API: `src/App.vue`, `src/api/codexGateway.ts`.
