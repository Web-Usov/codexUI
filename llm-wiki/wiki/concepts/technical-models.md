# Technical models and chat titles

Technical model selection is stored per provider and applies to WebUI and Telegram. Same as chat follows the conversation model. Title generation runs after the first accepted text in a separate ephemeral worker, preserves manual names and retains the initial/fallback name if generation fails. These extra requests use provider/account allowance.

Telegram voice summary uses the native Codex technical preference/default and native account even when the answer's provider differs. It is not a switch of the conversation model. Thinking levels come from each model's metadata and are captured in queued turns.

Sources: [maintained contracts](../../raw/projects/maintained-codexui-contracts.md). See [models guide](../../../docs/models-and-providers.md).
