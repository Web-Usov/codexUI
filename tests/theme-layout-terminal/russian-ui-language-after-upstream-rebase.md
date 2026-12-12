### Russian UI language after upstream rebase

#### Prerequisites/Setup
- Start the app with `pnpm run dev` and open Settings.

#### Steps
1. Select Russian as the UI language.
2. Open the home screen, Skills Hub, an existing chat, and the composer controls.
3. Open the project import and export controls, and inspect the export dialog.
4. Switch between light and dark themes. Check Notifications, terminal and message actions.
5. With `VITE_DEFAULT_UI_LANGUAGE=ru` and no saved preference, check that Russian is selected. Select English and refresh. English must persist.

#### Expected Results
- New navigation, plugin, automation, composer, project, and dialog labels appear in Russian.
- Product names, API key examples, and example URLs retain their original spelling.
- Controls remain readable in both themes.

#### Rollback/Cleanup
- Restore the previous UI language and theme in Settings.
