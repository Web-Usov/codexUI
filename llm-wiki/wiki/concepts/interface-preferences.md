# Language, notifications and subagents

Explicit language preference in browser storage takes precedence over build-time VITE_DEFAULT_UI_LANGUAGE and English fallback. The supported choices are en, zh-CN and ru, without browser locale auto-detection or modification of authored conversation content.

Notifications are opt-in and require browser permission, HTTPS/localhost and an open app client. Successful replies and actionable requests can notify; focused viewing suppresses alerts. Production service-worker coordination does not constitute autonomous push with all tabs closed.

Subagents displays reported events from loaded history and navigable child chats, not exhaustive independent monitoring of every child process. Expanding it does not fetch every child history.

Sources: [maintained contracts](../../raw/projects/maintained-codexui-contracts.md). See [interface guide](../../../docs/interface.md) and [chat guide](../../../docs/chat.md#subagents-and-questions).
