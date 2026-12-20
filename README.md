# 🔥 codexapp

### 🚀 Run Codex App UI Anywhere: Linux, Windows, or Termux on Android 🚀

[![npm](https://img.shields.io/npm/v/codexapp?style=for-the-badge&logo=npm&logoColor=white)](https://www.npmjs.com/package/codexapp)
[![platform](https://img.shields.io/badge/Platform-Linux%20%7C%20Windows%20%7C%20Android-blue?style=for-the-badge)](#-quick-start)
[![node](https://img.shields.io/badge/Node-18%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![license](https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge)](./LICENSE)

> **Codex UI in your browser. No drama. One command.**
>  
> **Yes, that is your Codex desktop app experience exposed over web UI. Yes, it runs cross-platform.**

```text
 ██████╗ ██████╗ ██████╗ ███████╗██╗  ██╗██╗   ██╗██╗
██╔════╝██╔═══██╗██╔══██╗██╔════╝╚██╗██╔╝██║   ██║██║
██║     ██║   ██║██║  ██║█████╗   ╚███╔╝ ██║   ██║██║
██║     ██║   ██║██║  ██║██╔══╝   ██╔██╗ ██║   ██║██║
╚██████╗╚██████╔╝██████╔╝███████╗██╔╝ ██╗╚██████╔╝██║
 ╚═════╝ ╚═════╝ ╚═════╝ ╚══════╝╚═╝  ╚═╝ ╚═════╝ ╚═╝
```

---
<img width="1366" height="900" alt="image" src="https://github.com/user-attachments/assets/1a3578ba-add8-49a2-88b4-08195a7f0140" />

## 🤯 What Is This?
**`codexapp`** is a lightweight bridge that gives you a browser-accessible UI for Codex app-server workflows.

You run one command. It starts a local web server. You open it from your machine, your LAN, or wherever your setup allows.  

**TL;DR 🧠: Codex app UI, unlocked for Linux, Windows, and Termux-powered Android setups.**

---

## ⚡ Quick Start
> **The main event.**

```bash
# 🔓 Run instantly (recommended)
npx @brutalstrikedevs/codexapp

# 🌐 Then open in browser
# http://localhost:18923
```

By default, `codexapp` now also starts:

```bash
cloudflared tunnel --url http://localhost:<port>
```

It prints the tunnel URL, terminal QR code, and password together in startup output.  
Use `--no-tunnel` to disable this behavior.

If you are using a provider or AI gateway that is already authenticated and do not want `codexapp` to force `codex login` during startup, use:

```bash
npx @brutalstrikedevs/codexapp --no-login
```

### Linux 🐧
```bash
node -v   # should be 18+
npx @brutalstrikedevs/codexapp
```

Maintainers: follow [the npm publishing procedure](docs/publishing.md) to release `@brutalstrikedevs/codexapp`.

### Windows 🪟 (PowerShell)
```powershell
node -v   # 18+
npx @brutalstrikedevs/codexapp
```

### Termux (Android) 🤖
```bash
pkg update && pkg upgrade -y
pkg install nodejs -y
npx @brutalstrikedevs/codexapp
```

Android background requirements:

1. Keep `codexapp` running in the current Termux session (do not close it).
2. In Android settings, disable battery optimization for `Termux`.
3. Keep the persistent Termux notification enabled so Android is less likely to kill it.
4. Optional but recommended in Termux:
```bash
termux-wake-lock
```
5. Open the shown URL in your Android browser. If the app is killed, return to Termux and run `npx @brutalstrikedevs/codexapp` again.

---

## iPhone / iPad via Tailscale Serve

If you want to use codexUI from iPhone or iPad Safari, serving it over HTTPS is recommended.

A practical private setup is to run codexUI locally and publish it inside your tailnet with Tailscale Serve:

```powershell
npx @brutalstrikedevs/codexapp --no-tunnel --port 5900
tailscale serve --bg 5900
```

Then open:

```text
https://<your-machine>.<your-tailnet>.ts.net
```

This setup worked well in practice for:

- iPhone Safari access
- Add to Home Screen
- the built-in dictation / transcription feature in the app
- viewing the same projects and conversations from the Windows host

Notes:

- Tailscale Serve keeps access private to your tailnet
- on iOS, HTTPS / secure context appears to be important for mobile browser access and dictation
- some minor mobile Safari CSS issues may still exist, but they do not prevent normal use
- depending on proxying details, authentication behavior may differ from direct remote access
- if conversations created in the web UI do not immediately appear in the Windows app, restarting the Windows app may refresh them

---

## ✨ Features
> **The payload.**

- 🚀 One-command launch with `npx @brutalstrikedevs/codexapp`
- 🌍 Cross-platform support for Linux, Windows, and Termux on Android
- 🖥️ Browser-first Codex UI flow on `http://localhost:18923`
- 🌐 LAN-friendly access from other devices on the same network
- 🧪 Remote/headless-friendly setup for server-based Codex usage
- 🔌 Works with reverse proxies and tunneling setups
- ⚡ No global install required for quick experimentation
- 🎙️ Built-in hold-to-dictate voice input with transcription to composer draft
- 🤖 Optional Telegram bot bridge: send messages to bot, forward into mapped thread, send assistant reply back to Telegram
- 💾 Project portability: export a project as a ZIP from project or thread menus, including matching Codex chat JSONL history under `.codex-project/chats/`
- 📦 Project import: restore exported project ZIPs from the browser via `Import Project`
- 🔁 Imported chats are rewritten for the destination `CODEX_HOME`, project path, and currently selected provider/model so they can be resumed in the new environment
- ⚙️ Project ZIP performance: exports stream ZIP bytes with response backpressure handling and skip generated/git-ignored folders; imports still buffer the selected ZIP once because the browser upload arrives as a single file

### Telegram Bot Bridge (Optional)

Set these environment variables before starting `codexapp`:

```bash
export TELEGRAM_BOT_TOKEN="<your-telegram-bot-token>"
export TELEGRAM_ALLOWED_USER_IDS="<your-telegram-user-id>,<optional-second-id>"
export TELEGRAM_DEFAULT_CWD="$PWD" # optional, defaults to current working directory
npx @brutalstrikedevs/codexapp
```

`TELEGRAM_ALLOWED_USER_IDS` is required for safe access. Only allowlisted Telegram user IDs can use the bridge. If no allowed user IDs are configured, incoming Telegram messages are rejected.

To find your Telegram user ID:

1. Send a message to your bot.
2. Run `curl "https://api.telegram.org/bot<your-telegram-bot-token>/getUpdates"`.
3. Read `message.from.id` from the returned update payload.

Bot commands:

- `/start` show quick help and thread picker
- `/threads` list recent threads and pick one
- `/newthread` choose a local project, create one or use the default directory for a new thread
- `/thread <threadId>` map current Telegram chat to an existing thread
- `/current` show currently connected thread for this chat
- `/history` show recent history for current thread
- `/status` show bridge/mapping status
- `/whoami` show your Telegram user/chat IDs and authorization state
- `/help` show command reference

Thread links live for the current service session. If no thread is linked (including after a restart), send your message as usual. The bot asks where to send it. **Create a new thread** opens the same project picker as `/newthread`. **Choose an existing thread** lists recent threads. Selecting a destination sends the original message once and connects the chat for subsequent messages. **Cancel** discards the pending message.

The picker uses the WebUI workspace. Saved local folders follow the shared project order and labels. Without saved roots, projects come from non-archived threads. Use the arrows and **More projects** to browse. **Default folder** keeps the configured `TELEGRAM_DEFAULT_CWD` behavior. Choosing a project starts the thread in that folder. With `/newthread` the previous link stays in place until the new thread starts. Send the first prompt after the bot confirms the switch.

To create a local project, choose **Create a project** and send one folder name. The suggested parent is the parent of the selected project, then the parent of the first listed project, with the server user's home as fallback. Use **Change folder** to enter an existing absolute parent path on the server. Review the full path and tap **Create project and thread**. Folder names and paths are form fields and never become prompts. Both clients use the same creation and registration code. An existing folder is never overwritten. When saving the first project, CodexUI keeps the project folders already visible through thread history in its workspace list.

Only the sender can choose. The bot holds one pending message per chat in memory for up to 10 minutes. It waits for your choice before downloading files, transcribing voice notes or starting a turn. A second message while you are choosing gets a reminder and must be resent. After expiry or another restart, send the pending message again. While choosing, `/threads` opens the same picker. Finish or cancel the choice before using `/thread` or `/newthread`.

After you pick a thread from `/threads`, the bot shows the same recent history as `/history`. Each entry starts with 🔵 for your messages, 🟡 for progress, ❓ for interactive questions or 🟢 for final replies and older replies without a phase. The preview fits up to 12 entries in one message, even when live progress is off.

In **Settings → Telegram**, enable **Receive progress messages** and save to forward completed Codex progress updates to all linked chats, each for its own thread. This is off by default. With updates enabled, each message begins with 🟡 for progress or 🟢 for the final reply, followed by the Codex thread title in bold. The body starts on the next line. Progress text is italicized. Only text marked as commentary or a partial answer is forwarded early. Text without a phase label waits for the final reply.

**Receive progress messages** also shares local images Codex opens in that thread, including screenshots that may contain private information. Each completed WebUI image preview (`imageView`) arrives as a separate 🟡 message in order, even without a text caption. Previews support local PNG, JPEG, WebP and GIF files up to 10 MiB each. The bot omits the original file name and path. History does not resend these files. Streaming fragments, reasoning events and other tool output are excluded.

In **Settings → Telegram**, enable **Receive voice replies** to add one short AI-generated voice note to each successfully delivered final answer. The note replies to the Telegram post (or the last part of a split message) with notifications muted. Text still arrives immediately. Progress updates, user messages, interactive questions and history stay text-only for this feature. Both Telegram checkboxes are independent, off by default and apply to all linked chats.

Voice replies require Node.js 22+, the optional `werift` package, a ChatGPT sign-in in Codex CLI, and Codex Realtime v3 over WebRTC with outbound media connectivity. Tested with Codex CLI 0.177.3. The server sends a bounded, cleaned version of the final answer to the Codex technical model, then sends its spoken summary to Codex Realtime. This uses your account limits even if the answer came from a different provider. The technical model preference for Codex applies, falling back to the configured Codex default. Each step runs in a separate ephemeral thread. No microphone, separate API key or external speech provider is required.

Telegram uses one fixed speaker, **Spruce** (`orbit`), in every chat. With Codex CLI 0.177.3, the account must already have Spruce selected. The bot checks the account preference and waits for Realtime to acknowledge the same voice on each new call. It does not change account settings. If the check fails, only the text is delivered. Intonation and pacing can still vary. Each recording ends its own call to avoid streaming silence between messages.

The summary aims for 15–40 seconds in the language of the answer and may omit details. Refer to the text for exact commands, identifiers and important decisions. Unavailable audio, cancellation, a changed chat binding or an overloaded queue can leave a text-only reply. A failed voice upload never retries the text. Disable **Receive voice replies** and save to cancel outstanding recordings.

A linked chat also receives accepted WebUI prompts (🔵), including queued prompts when they start. Only link trusted chats. This shares the user's text even when progress is off. Telegram-originated prompts are not echoed. Documents and photos become Codex attachments. Only the caption, if present, supplies the prompt. An uncaptioned upload leaves the request empty, just like in the WebUI. Downloads are limited to 20 MB per file. Voice notes are sent to the Codex dictation service using the signed-in account. Their transcript is submitted as text. Audio sent as a file remains an attachment.

For structured asynchronous questions (❓), choose an option or type an answer above the WebUI composer and press **Send**. In Telegram, tap an inline option or use **Reply** on the question to type your answer. Multiple questions are asked in sequence in Telegram. The first complete response from either client goes to the running turn. The controls expire when the turn ends. Ordinary messages and permission approvals are separate.

Once Codex accepts the complete response, the bot replies to each question answered by button with 🔵, the thread title and the full selected option. These replies appear only in the chat where you tapped the buttons, even with progress disabled. Typed Telegram answers stay in the conversation without a second copy.

In **Settings → Model for technical requests**, select the model used to generate short names for new chats. **Same as chat** uses the conversation model. The selection is saved per provider and applies to WebUI and Telegram. Naming runs once in the background after the first text prompt is accepted; it does not add a message to the conversation. Manual names are preserved. If generation fails, the initial title remains.

Final replies use Telegram [Rich Messages](https://core.telegram.org/bots/api#sendrichmessage). Text and images appear in order inside one post, with the thread title shown once when progress is enabled. Rich Markdown supports headings, lists, tables and code. Progress updates and mirrored prompts still use regular messages.

Absolute local paths and `file://` images are uploaded with the post. Telegram fetches HTTPS images directly. GIF and SVG files use document blocks. The bridge handles up to eight images per reply and 10 MiB per local image. Missing images get a notice. Image examples in code and user prompts stay literal.

The thread picker and `/history` show one rich preview of up to 12 recent entries within a 3500-character budget. The preview shows image labels without reopening old files. Telegram receives the previous message format if a post exceeds the bridge's 32,768-character limit or Telegram explicitly rejects the format or upload. A timeout, rate limit or ambiguous server response does not trigger a second delivery.

---

## 🧩 Recent Product Features (from main commits)
> **Not just launch. Actual UX upgrades.**

- 🗂️ Searchable project picker in new-thread flow
- ➕ "Create Project" button next to "Select folder" with browser prompt
- 📌 New projects get pinned to top automatically
- 🧠 Smart default new-project name suggestion via server-side free-directory scan (`New Project (N)`)
- 🔄 Project order persisted globally to workspace roots state
- 🧵 Optimistic in-progress threads preserved during refresh/poll cycles
- 📱 Mobile drawer sidebar in desktop layout (teleported overlay + swipe-friendly structure)
- 🎛️ Skills Hub mobile-friendly spacing/toolbar layout improvements
- 🪟 Skill detail modal tuned for mobile sheet-style behavior
- 🧪 Skills Hub event typing fix for `SkillCard` select emit compatibility
- 🎙️ Voice dictation flow in composer (`hold to dictate` -> transcribe -> append text)

---

## 🌍 What Can You Do With This?

| 🔥 Use Case | 💥 What You Get |
|---|---|
| 💻 Linux workstation | Run Codex UI in browser without depending on desktop shell |
| 🪟 Windows machine | Launch web UI and access from Chrome/Edge quickly |
| 📱 Termux on Android | Start service in Termux and control from mobile browser |
| 🧪 Remote dev box | Keep Codex process on server, view UI from client device |
| 🌐 LAN sharing | Open UI from another device on same network |
| 🧰 Headless workflows | Keep terminal + browser split for productivity |
| 🔌 Custom routing | Put behind reverse proxy/tunnel if needed |
| ⚡ Fast experiments | `npx` run without full global setup |

---

## 🖼️ Screenshots

### Skills Hub
![Skills Hub](docs/screenshots/skills-hub.png)

### Chat
![Chat](docs/screenshots/chat.png)

### Mobile UI
![Skills Hub Mobile](docs/screenshots/skills-hub-mobile.png)
![Chat Mobile](docs/screenshots/chat-mobile.png)

---

## 🏗️ Architecture

```text
┌─────────────────────────────┐
│  Browser (Desktop/Mobile)   │
└──────────────┬──────────────┘
               │ HTTP/WebSocket
┌──────────────▼──────────────┐
│         codexapp            │
│  (Express + Vue UI bridge)  │
└──────────────┬──────────────┘
               │ RPC/Bridge calls
┌──────────────▼──────────────┐
│      Codex App Server       │
└─────────────────────────────┘
```

---

## 🎯 Requirements
- ✅ Node.js `18+`
- ✅ Codex app-server environment available
- ✅ Browser access to host/port
- ✅ Microphone permission (only for voice dictation)

---

## 🐛 Troubleshooting

| ❌ Problem | ✅ Fix |
|---|---|
| Port already in use | Run on a free port or stop old process |
| `npx` fails | Update npm/node, then retry |
| Termux install fails | `pkg update && pkg upgrade` then reinstall `nodejs` |
| Can’t open from other device | Check firewall, bind address, and LAN routing |

---

## 🤝 Contributing
Issues and PRs are welcome.  
Bring bug reports, platform notes, and setup improvements.

---

## ⭐ Star This Repo
If you believe Codex UI should be accessible from **any machine, any OS, any screen**, star this project and share it. ⭐

<div align="center">
Built for speed, portability, and a little bit of chaos 😏
</div>

---

Forked from [pavel-voronin/codex-web-local](https://github.com/pavel-voronin/codex-web-local) by Pavel Voronin.
