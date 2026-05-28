# glowing-parakeet — Goose Meeting Bot

A Gong-style meeting bot for **Aiuto.live**. It syncs your Google Calendar,
auto-joins **external** meetings (Zoom / Google Meet / Teams) via
[Recall.ai](https://recall.ai), records + transcribes them (AI notetaker), and
powers the **Goose live chat** that answers questions in real time during the
call.

Recording can be **turned off mid-call** — the bot stays in the meeting and
Goose keeps answering live, but nothing is stored.

## What it does

1. **Calendar sync** — polls Google Calendar, finds upcoming meetings with at
   least one attendee outside your domain, and tracks them.
2. **Auto-join** — a few minutes before start, dispatches a Recall.ai bot into
   the call.
3. **Live transcription → Goose** — Recall streams real-time transcript to our
   webhook; it feeds an in-memory context that powers the Goose live chat over
   WebSocket.
4. **Recording toggle** — turn stored recording on/off at any time. Off =
   "live-only": bot stays, Goose works, nothing persisted.
5. **Post-call pipeline** (runs when the call ends):
   - Export the recording to file storage (local / Google Drive).
   - Generate AI notes (summary, action items, topics).
   - Scrub the transcript for deal insights (sentiment, objections, competitors,
     risks, buying signals, next steps).
   - Draft follow-up emails: one group recap + persona-tailored individual emails.
   - Attach everything to the CRM.

## Architecture

```
Google Calendar ──► calendarSync ──► botManager ──► Recall.ai (bot joins call)
                                          │
Recall webhooks ──► recallWebhooks ───────┤
   (transcript, status)                   ▼
                                    meetingStore ──► Goose live chat (WebSocket)
                                          │
                       call ends ──► postCall pipeline
                                          ├─ recordingDestinations (Drive / file)
                                          ├─ notetaker (notes)
                                          ├─ insights (deal intelligence)
                                          ├─ followupEmails (group + per-persona)
                                          └─ crm (attach to CRM)
```

Key source files:

| Area | File |
| --- | --- |
| Config | `src/config/env.ts` |
| Calendar sync | `src/calendar/*` |
| Recall.ai client | `src/recall/recallClient.ts` |
| Bot orchestration + recording toggle | `src/bot/botManager.ts` |
| Goose live chat | `src/goose/*`, `src/server/ws.ts` |
| Post-call pipeline | `src/integrations/*`, `src/notetaker/*` |
| HTTP API + webhooks | `src/server/app.ts`, `src/webhooks/recallWebhooks.ts` |

## Setup

```bash
npm install
cp .env.example .env   # fill in your keys
npm run dev            # or: npm run build && npm start
```

Open <http://localhost:3000> for the live-chat demo UI. It works without any
keys: create a test meeting, simulate transcript lines, toggle recording, and
(with an `ANTHROPIC_API_KEY`) chat with Goose.

### Required credentials

- **Recall.ai** (`RECALL_API_KEY`, `RECALL_REGION`) — joins real meetings.
- **Google Calendar** (`GOOGLE_CLIENT_ID/SECRET`, `GOOGLE_REFRESH_TOKEN`) —
  visit `/auth/google` once to obtain the refresh token. Set `INTERNAL_DOMAINS`
  to define what counts as "external".
- **Anthropic** (`ANTHROPIC_API_KEY`) — Goose live chat, notes, insights, emails.

All three degrade gracefully: missing a key disables only that feature.

### Optional

- `RECORDING_DESTINATIONS=local,gdrive` + `GOOGLE_DRIVE_FOLDER_ID`
- `CRM_PROVIDER=webhook` + `CRM_WEBHOOK_URL` (HubSpot/Salesforce route through
  the webhook connector until first-class connectors land).

See `.env.example` for the full list.

## HTTP API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/meetings` | list tracked meetings |
| GET | `/api/meetings/:id` | full meeting record |
| POST | `/api/meetings/:id/recording` | `{ "enabled": false }` — toggle recording, keep Goose live |
| POST | `/api/meetings/:id/dispatch` | manually send the bot |
| POST | `/api/meetings/:id/leave` | bot leaves the call |
| POST | `/api/calendar/sync` | trigger a calendar sync now |
| POST | `/webhooks/recall` | Recall.ai event receiver |
| WS | `/ws?meetingId=:id` | Goose live chat |

## Notes & limitations

- State is in-memory (`src/store/meetingStore.ts`); swap for a database for
  production persistence.
- Recall webhook verification is a simple shared-secret gate; verify Recall's
  Svix signatures in production.
- HubSpot/Salesforce native connectors are stubbed behind the generic webhook
  connector interface (`src/integrations/crm.ts`).
