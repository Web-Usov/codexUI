### Russian UI language after upstream rebase

#### Prerequisites/Setup
- Start the app with `pnpm run dev` and open Settings.

#### Steps
1. Select Russian as the UI language.
2. Open the home screen, Skills Hub, an existing chat, an empty chat, and the composer controls. Check the load-earlier button in a long chat.
3. Open the project import and export controls, and inspect the export dialog.
4. Switch between light and dark themes. Check Notifications, terminal and message actions.
5. If the subagent panel is available, check its statuses and the Russian “Открыть чат” action.
6. With `VITE_DEFAULT_UI_LANGUAGE=ru` and no saved preference, check that Russian is selected. Select English and refresh. English must persist.

#### Expected Results
- New navigation, plugin, automation, composer, project, and dialog labels appear in Russian.
- Product names, API key examples, and example URLs retain their original spelling.
- Controls remain readable in both themes.
- At 375×812 the Git button keeps its icon and accessible name, leaving room for the title. The send button stays inside the composer. At 768×1024 the branch label returns.

#### Rollback/Cleanup
- Restore the previous UI language and theme in Settings.
