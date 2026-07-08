# Aiuto.live

A Claude-powered assistant you install on a real machine — with **desktop**,
**web**, and **phone** clients that all talk to the same local backend.

*"Aiuto" means "help." That's the whole job.*

## What it is
- **One backend** (`packages/server`) that talks to the Anthropic Claude API
  (`claude-opus-4-8` by default) and hosts everything.
- **Web client** (`packages/web`) — a chat UI, no build step.
- **Desktop launcher** (`packages/desktop`) — runs the backend and opens the app.
- **Phone app** (`apps/mobile`) — Expo/React Native, pairs with your desktop
  over the LAN.
- **A cross-platform install wizard** (`installer/`) — consent, config, done.
- **The voice** (`personas/aiuto.voice.md`) — the assistant's persona, a single
  file you edit. Replace the placeholder with your Claude project's voice.
- **A drop-in knowledge folder** (`knowledge/`) — the customer drops files and
  notes here; the assistant reads them and gives actionable answers during a call.

## Quick start
```bash
# 1. Install (asks consent, takes your API key, writes config)
bash installer/install.sh          # macOS / Linux
# powershell -ExecutionPolicy Bypass -File installer\install.ps1   # Windows
# npm run install:wizard           # any OS

# 2. Run it
npm start                          # backend + web  →  http://127.0.0.1:8787
npm run desktop                    # backend + opens the app

# 3. Connect a phone
#    Click "Connect phone" in the UI, then enter the code in the mobile app.
```

You need **Node.js 20+** and an **Anthropic API key**
(https://console.anthropic.com/).

## How it fits together
```
  web · desktop · phone  ─────▶  local backend  ─────▶  Claude API
                                 (voice + config + pairing)
```
The API key and every model call stay in the one local process — never in a
browser or on a phone. Full picture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Docs
- [docs/TESTING.md](docs/TESTING.md) — install on a machine and test with real data
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how the pieces connect
- [docs/PRIVACY.md](docs/PRIVACY.md) — what leaves the machine (only your chat text)

## The voice
`personas/aiuto.voice.md` is sent to Claude as the system prompt on every turn.
Edit it to change the assistant's personality — no restart needed. The current
file is a Claude Code–style placeholder; swap in your own project's voice.

---
For Aiuto.live growth.
