# Models and providers

## Conversation model and Thinking

Select the provider in Settings and the model in the composer. Existing chats retain their provider context; switching the application's default does not silently migrate all saved conversations. New-chat draft selection is separate from individual chats.

Thinking levels come from the selected model's advertised effort metadata, preserving catalog order and unfamiliar future values. A provider without this metadata uses legacy choices; the UI cannot make an upstream model support an unadvertised capability. Model/Thinking preferences are scoped to their context, and queued messages capture the values chosen when queued. Forking uses the source chat's resolved model rather than whichever unrelated chat is currently selected.

## Technical requests and chat names

In **Settings → Model for technical requests**, select a model or **Same as chat**. The preference is stored per provider and applies to WebUI and Telegram. It does not change the main conversation model.

After the first text prompt is accepted, a background worker can generate a semantic title. It uses a separate ephemeral thread and does not add a user-visible message to the conversation. Manual names are preserved; generation failure leaves the initial title. These are additional model requests and consume the applicable provider/account allowance. Local first-request naming provides the initial/fallback title.

Telegram voice summaries use the Codex technical-model preference, falling back to the configured native Codex default. They use the signed-in Codex account even if the answer came from a different provider. See [Telegram voice](telegram.md).

## Provider paths

| Provider | App-facing behavior |
| --- | --- |
| Native Codex | Codex app-server uses its configured account/model. Account features depend on valid authorization. |
| OpenCode Zen | Local Responses endpoint; upstream Responses/Chat route inferred per model from the shared catalog. Unsupported routes/tool capabilities are disabled or rejected. |
| OpenRouter | Local Responses adapter with provider-specific tool filtering and Responses/Completions selection. |
| Custom endpoint | OpenAI-compatible base URL, key, API format and optional JSON request overrides. |

Codex speaks Responses to the local bridge even when the upstream format is Chat Completions. This preserves the app-server tool loop. Model listings and upstream access can change; appearance in a catalog is not proof of a successful live completion. See [ProxySpec](../ProxySpec.md) and [Zen hybrid routing](../wiki/zen-hybrid-routing.md) for the implementation contract.

## Custom request overrides

In **Settings → Custom endpoint → Request overrides (JSON)**, enter a JSON object, for example:

```json
{
  "temperature": 0.2,
  "reasoning_effort": "none"
}
```

Save the provider. These fields are added to the upstream request after protocol conversion, in both Responses and Completions modes. They persist across reload. Invalid JSON and non-object values are rejected. Structural keys `model`, `input`, `messages`, `instructions`, `tools`, `tool_choice` and `stream` remain controlled by CodexUI and cannot be replaced this way. An endpoint may reject otherwise valid JSON fields it does not support. Clear with `{}`.

For session-aware custom upstreams, valid Codex `thread-id` (or fallback `session-id`) becomes `session-id` and `x-opencode-claude-session`. Different Codex conversations therefore keep separate upstream session keys even when they share an AGENTS.md preamble. Missing/malformed IDs do not generate those headers.

The Chat adapter collects instructions plus system/developer entries into one leading system message for strict providers such as Qwen; it preserves conversation/tool order. This is format normalization, not an added product prompt.

## Limits

Provider auth, rate limits, context size, attachment formats, hosted tools and model quality still constrain requests. Zen transfers portable history across API families; private reasoning state does not transfer between them. The proxy does not silently retry a different API after an error or partial response. Preserve the actual upstream error when diagnosing failures.

Manual scenarios: [Providers and models](../tests/providers-models/index.md), [Auth and runtime](../tests/auth-docker-runtime/index.md).
