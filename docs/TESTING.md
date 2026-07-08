# Aiuto.live — Installing & Testing on a Real Machine

This is the guide for putting Aiuto.live on an active machine and testing it
with real data.

## 1. Prerequisites
- Node.js 20 or newer (https://nodejs.org/)
- An Anthropic API key (https://console.anthropic.com/)

## 2. Install
From the project folder, run the wizard for your OS:

**macOS / Linux**
```bash
bash installer/install.sh
```

**Windows (PowerShell)**
```powershell
powershell -ExecutionPolicy Bypass -File installer\install.ps1
```

Or directly, on any OS:
```bash
npm run install:wizard
```

The wizard will:
1. Show the privacy terms and ask you to consent.
2. Take your API key (input is hidden).
3. Ask for a name, model, port, data scope, and whether phones may connect.
4. Write `.env` and run `npm install`.

## 3. Start it
```bash
npm start           # backend + web
# or
npm run desktop     # backend + opens the app in your browser
```

Open `http://127.0.0.1:8787` (or the port you chose). Type a message — the
assistant replies using your configured voice and model. This is the point where
you're "testing the software with real data": everything you type is a real
request against the real Claude API.

## 4. Give it call reference (drop-in folder)
The wizard created a knowledge folder (default `knowledge/`, or the path you
chose). Drop files in there for the assistant to use during a call:

- Account notes, call scripts, FAQs, pricing/policy sheets, playbooks.
- Text formats are read directly: `.md .txt .csv .tsv .json .yaml .yml .log .html`.
- Export PDFs/Word docs to text or markdown to include them.

Files update live — edit them and the next message uses the new content. The web
UI shows how many reference files are loaded. Ask a question the files answer and
the assistant will use them (and name the file it drew from).

## 5. Connect your phone
1. Build/run the mobile app (`apps/mobile`): `cd apps/mobile && npm install && npx expo start`,
   then open it in Expo Go or a simulator.
2. On the desktop UI, click **Connect phone** — it shows a LAN address and a
   6-digit code.
3. In the phone app, enter that address and code. You're paired.
4. The phone now chats through the same backend as the desktop and web.

Phone and desktop must be on the same local network, and the wizard's
"allow phone to connect" option must have been enabled (`AIUTO_HOST=0.0.0.0`).

## 6. Verifying the stack (no valid key needed)
You can confirm the plumbing without spending tokens:

```bash
curl http://127.0.0.1:8787/health          # { ok, configured }
curl http://127.0.0.1:8787/api/config      # name, persona, model
curl -X POST http://127.0.0.1:8787/api/pair/new   # returns a code + LAN url
```

A real chat requires a valid API key. With an invalid key, `/api/chat/complete`
returns the Anthropic authentication error — which confirms the request reached
the API and only the key is wrong.

## 7. Changing the voice
Edit `personas/aiuto.voice.md` and send another message — the new voice takes
effect immediately, no restart. Drop in your Claude project's exact persona here.

## Troubleshooting
- **"assistant not configured"** — run the wizard; `.env` has no API key.
- **Phone can't connect** — check both devices are on the same Wi-Fi, the code
  hasn't expired (5 min), and the install allowed LAN access.
- **Port in use** — re-run the wizard and pick a different port, or edit
  `AIUTO_PORT` in `.env`.
