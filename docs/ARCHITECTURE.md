# Aiuto.live — Architecture

Aiuto.live is one backend with three clients. Everything routes through a single
local server, which is the only component that talks to the Claude API.

```
                         ┌─────────────────────────────────────┐
   Web browser  ───────▶ │                                     │
   Desktop app  ───────▶ │   Aiuto.live backend  (Express)     │ ───▶  Claude API
   Phone (LAN)  ───────▶ │   packages/server                   │       (claude-opus-4-8)
                         │                                     │
                         │   • /api/chat        (SSE stream)   │
                         │   • /api/chat/complete (JSON)       │
                         │   • /api/pair/*      (device pair)  │
                         │   • /api/config, /health            │
                         │   • serves the web client           │
                         └─────────────────┬───────────────────┘
                                           │ reads
                                  personas/aiuto.voice.md  ← the assistant's "voice"
                                  knowledge/               ← customer drop-in files (call reference)
                                  .env                     ← config + API key
```

## Components

| Path                    | What it is                                                       |
| ----------------------- | --------------------------------------------------------------- |
| `packages/server`       | The backend. Claude integration, chat, pairing, static hosting. |
| `packages/web`          | The web client (plain HTML/CSS/JS, no build step).              |
| `packages/desktop`      | Desktop launcher — starts the server and opens the UI.          |
| `apps/mobile`           | The phone app (Expo / React Native).                            |
| `installer/`            | The cross-platform install wizard + bootstrap scripts.          |
| `personas/aiuto.voice.md` | The assistant's persona/voice (the system prompt).            |
| `knowledge/`            | Customer drop-in folder. Files here are loaded as call reference. |
| `.env`                  | Runtime config (written by the wizard; git-ignored).            |

## The "voice"
`personas/aiuto.voice.md` is loaded verbatim and sent to Claude as the system
prompt on every turn. Editing it changes the assistant's personality with no
restart (it's re-read when the file's mtime changes). Replace the placeholder
with the exact voice from your Claude project when you have it — nothing else in
the code needs to change.

## Call reference (the knowledge folder)
`AIUTO_KNOWLEDGE_DIR` (default `knowledge/`) is a folder the customer drops files
into — account notes, scripts, FAQs, policies, playbooks. On each turn the
server reads the text files there and appends them to the system prompt as a
"reference material for this call" block, so the assistant gives actionable,
grounded answers and cites the file it drew from. Files update live (re-read
when they change), text formats are read directly, binaries are skipped, and the
total is capped to stay within the context window. Loading is disabled when the
data scope is `none`. The folder stays on the machine and is git-ignored.

## The model
Configured by `AIUTO_MODEL`, default `claude-opus-4-8` (Anthropic's most capable
model). Requests use adaptive thinking and stream responses.

## Pairing (phone → desktop)
1. Desktop/web calls `POST /api/pair/new` (allowed only from the local machine)
   and shows a 6-digit code + the LAN URL.
2. The phone enters the URL and code; `POST /api/pair/redeem` returns a bearer
   token stored on the device.
3. The phone sends chats with `Authorization: Bearer <token>`.

Local requests (same machine) don't need a token; remote requests must present a
valid one.

## Why one server for all clients
Keeping the Claude API key and all model calls in one local process means the
key never ships to a browser or phone, the voice/config lives in one place, and
the desktop, web, and mobile experiences stay identical because they share a
backend.
