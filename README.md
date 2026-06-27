# Nebula AI Code

A desktop AI chatbot built with **Electron + Node.js**, supporting **OpenRouter** and **local GGUF** models, with chat history, folders, memory, streaming, a code canvas, agent tools, auth, and a polished ChatGPT-style UI.

## Features

- **Auth**: local accounts (bcrypt + JWT), login & register pages.
- **Sidebar**: New chat, New folder, chats inside folders, delete (×) per chat, profile (display name, avatar, username), settings, dark/light toggle.
- **Chat**: text streaming, markdown + fenced code blocks with copy buttons, user/assistant bubbles.
- **Memory**: assistant remembers prior chats via compact summaries (keeps token usage low instead of dumping full history).
- **Model changer**: dropdown listing every model from the `/models` folder.
- **Mode changer**: dropdown for **Normal** and **Agent** modes.
- **Agent mode**: tools for create/read/edit (by start/end line) files, run commands, and web search, scoped to a chosen workspace.
- **Visuals**: animated aurora login, gradient orb logo, smooth transitions, emoji picker.

## Install & run

```bash
npm install
npm start
```

> `node-llama-cpp` and `better-sqlite3` build native bindings, so you need build tools
> (on Windows: "Desktop development with C++"; on macOS: Xcode CLT; on Linux: build-essential).

## Models folder

Add one `.json` descriptor per model in `/models`. The **file name = model name**.
For local models, also place the `.gguf` weight in `/models`.

```json
{
  "Model type": "openrouter",
  "Api": "sk-or-your-key",
  "Agent-support": "yes",
  "Api-base-url": "https://openrouter.ai/api/v1",
  "Model": "openai/gpt-4o"
}
```

See `models/Example-GPT-4o.json` and `models/Example-Local-Llama.json`.

## Architecture

```
main.js          Electron main; boots embedded Express backend, opens window
preload.js       Secure IPC bridge (api base, directory picker)
backend/         Express API: auth, store (SQLite), models, openrouter, local-llm, memory, agent/
renderer/        UI: login.html, app.html, css/styles.css, js/ (api, auth, markdown, sidebar, chat, app)
models/          Your model .json descriptors + .gguf weights
```

## Notes & next steps

- Agent file/cmd tools run on your machine inside the selected workspace; only enable agent mode for models you trust.
- Web search uses DuckDuckGo HTML (no key). Swap `backend/agent/tools.js` `web_search` for Tavily/Brave if you have a key.
- Local streaming uses `node-llama-cpp`; first load of a `.gguf` is slow while it warms up.
