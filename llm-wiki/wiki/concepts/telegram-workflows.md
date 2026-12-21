# Telegram workflows

Bot settings persist in telegram-bridge.json; current thread bindings and pending destinations are in memory. An unlinked prompt waits for destination selection and uses the same local project creation/registration as WebUI. Captionless media does not invent a prompt; voice notes use native Codex dictation.

Accepted WebUI prompts mirror without echoing Telegram-originated prompts. Optional completed progress/image previews are ordered, and final rich replies are scoped to the completed turn. Shared live questions resolve after the first accepted complete answer; Telegram buttons receive receipts after acceptance. Ambiguous transport failures do not cause blind redelivery.

Optional voice summarizes a delivered final answer, uses bounded serialized jobs and requires acknowledged Spruce/orbit on each new Realtime call. Failed audio leaves text intact. Dependencies and limits belong in the [Telegram guide](../../../docs/telegram.md) and [compatibility matrix](../../../docs/compatibility.md).

Source: [maintained contracts](../../raw/projects/maintained-codexui-contracts.md).
