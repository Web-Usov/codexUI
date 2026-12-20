# Interface preferences

## Language and appearance

In Settings choose **English**, **简体中文**, or **Русский**. An explicit browser-local choice has priority. Otherwise the build-time `VITE_DEFAULT_UI_LANGUAGE` may select `ru` or `zh-CN`; the fallback is English. There is no browser-language auto-detection. The build-time variable does not replace a choice already saved in that browser.

Language changes affect application UI strings, not user/assistant content. Translation coverage varies and Telegram commands/messages have their own implementation. Do not assume complete translation of every surface.

Appearance supports System, Light and Dark. System follows the operating system. Mobile uses a collapsible sidebar; long drafts can expand the composer. Chat code, emphasis and dates retain their theme-specific styling.

## Browser notifications

Open **Settings → Notifications**, enable notifications and grant browser permission. They start off; permission is requested through this control. Optional **Play sound** appears under the enabled setting and uses the system notification sound where supported.

Notifications cover successful turn completion, permission approvals and requests for a response. Failed or interrupted turns are not announced as ready. The notification includes a generic title, not the conversation text. Clicking it opens the relevant chat; it does not answer a question or approve a command.

No alert is shown while the chat is being viewed in a focused app tab. Production's service worker coordinates multiple app tabs and notification clicks; preferences survive reload. A supported browser and HTTPS or localhost are required. If permission was denied, change it in browser settings and reload.

Keep the app open: this is event-driven notification from an active client, not independent server push after every tab closes. Browser/OS rules control sound and background delivery. Notifications and Telegram progress/voice settings are independent.

Manual scenarios: [browser notifications](../tests/thread-loading-state/browser-notifications.md), [language](../tests/theme-layout-terminal/russian-ui-language-after-upstream-rebase.md).
