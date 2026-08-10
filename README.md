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
   WebSocket. Goose listens for what's said AND what's conspicuously *not*
   said, and the 🌶️ button hands the rep spicy tier-2/3 questions to ask in
   the next 30 seconds. Goose's voice is built on a core philosophy — *sales
   is the ability to effectively and timely identify and communicate value* —
   plus distilled teachings from Carnegie (*How to Win Friends and Influence
   People*), Gitomer (*Little Red Book of Selling*), and *The Challenger Sale*
   (see `src/goose/philosophy.ts`).
4. **Recording toggle** — turn stored recording on/off at any time. Off =
   "live-only": bot stays, Goose works, nothing persisted.
5. **Post-call pipeline** (runs when the call ends):
   - Export the recording to file storage: local, Google Drive, Amazon S3,
     Dropbox, or SharePoint/OneDrive (downloaded once, fanned out to each).
   - Generate AI notes (summary, action items, topics).
   - Scrub the transcript for deal insights (sentiment, objections, competitors,
     risks, buying signals, next steps).
   - Draft follow-up emails: one group recap + persona-tailored individual
     emails. Tone is deliberately human and value-driven; drafts are stored for
     human review (not auto-sent), and can optionally be created as Gmail drafts
     in the synced account (`FOLLOWUP_GMAIL_DRAFTS=true`).
   - **Deal coaching**: surface information gaps and layered 2nd/3rd-level
     discovery questions to uncover more pain, with a recommendation to advance,
     keep discovering, or disqualify fast.
   - Attach everything (recording links + notes + insights) to the CRM
     (Salesforce or HubSpot natively, or any CRM via the generic webhook
     connector).

## Architecture

```
Google Calendar ──► calendarSync ──► botManager ──► Recall.ai (bot joins call)
                                          │
Recall webhooks ──► recallWebhooks ───────┤
   (transcript, status)                   ▼
                                    meetingStore ──► Goose live chat (WebSocket)
                                          │
                       call ends ──► postCall pipeline
                                          ├─ storage (Drive/S3/Dropbox/SharePoint/local)
                                          ├─ notetaker (notes)
                                          ├─ insights (deal intelligence)
                                          ├─ followupEmails (group + per-persona)
                                          ├─ dealCoach (gaps + layered questions)
                                          └─ crm (Salesforce / webhook)
```

Key source files:

| Area | File |
| --- | --- |
| Config | `src/config/env.ts` |
| Calendar sync | `src/calendar/*` |
| Recall.ai client | `src/recall/recallClient.ts` |
| Bot orchestration + recording toggle | `src/bot/botManager.ts` |
| Goose live chat | `src/goose/*`, `src/server/ws.ts` |
| Post-call pipeline | `src/integrations/postCall.ts` |
| Recording storage connectors | `src/integrations/storage/*` |
| Insights / coaching / emails / CRM | `src/integrations/{insights,dealCoach,followupEmails,gmailDrafts,crm}.ts` |
| HTTP API + webhooks | `src/server/app.ts`, `src/webhooks/recallWebhooks.ts` |

## Demo mode (zero credentials)

The full flow runs end-to-end without any API keys: a mock LLM provides
realistic notes, insights, coaching, and email drafts so you can walk a
stakeholder through the whole product. Real Anthropic, Recall, and Google keys
take over automatically as soon as they are set.

```bash
npm install
npm run build && npm start    # listens on :3000
# open http://localhost:3000, click "Load sample meeting"
```

From the UI you can:
- toggle recording off (the meeting flips to `live_only` — bot stays, Goose stays);
- ask Goose a question in the live chat (streams a grounded reply);
- click **Generate post-call output** to get summary, action items, insights,
  deal-coaching gaps with 2nd/3rd-level discovery questions, and the group +
  per-persona email drafts.

The same flow is also exposed as HTTP:

```bash
MID=$(curl -s -X POST localhost:3000/api/demo/seed | jq -r .id)
curl -s -X POST localhost:3000/api/meetings/$MID/recording -d '{"enabled":false}' -H 'content-type: application/json'
curl -s -X POST localhost:3000/api/meetings/$MID/finalize | jq '.followupEmails.group.subject, .coaching.recommendation'
```

## Deploying to a demo environment

A multi-stage `Dockerfile` is included.

```bash
docker build -t goose-meeting-bot .
docker run --rm -p 3000:3000 \
  -e PUBLIC_BASE_URL=https://your-demo.example.com \
  goose-meeting-bot
```

Drop the image into anything that runs containers (Render, Fly.io, Railway,
Cloud Run, ECS, Kubernetes). Set the env vars from `.env.example` for whichever
integrations you want to switch from mock to real — everything else stays in
mock/demo mode and the app keeps working.

## Setup (full / production)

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

- **Recording storage** — `RECORDING_DESTINATIONS=local,gdrive,s3,dropbox,sharepoint`
  (set whichever you use). Each has its own config block in `.env.example`
  (S3 bucket, Dropbox token, Microsoft Graph app creds, etc.). A selected
  destination that isn't fully configured is skipped with a warning.
- **CRM** — `CRM_PROVIDER=salesforce` (+ `SALESFORCE_INSTANCE_URL`,
  `SALESFORCE_ACCESS_TOKEN`), `CRM_PROVIDER=hubspot` (+ `HUBSPOT_ACCESS_TOKEN`),
  or `CRM_PROVIDER=webhook` (+ `CRM_WEBHOOK_URL`) for any other CRM via
  Zapier/Make/custom.
- **Gmail drafts** — `FOLLOWUP_GMAIL_DRAFTS=true` creates the follow-up emails
  as drafts in the synced Google account for review (re-run `/auth/google` so
  the token includes the `gmail.compose` scope).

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
- Salesforce logs the meeting as a `Task` (relate it to an Account/Opportunity
  with `SALESFORCE_DEFAULT_WHAT_ID`); HubSpot logs a `Note` associated to
  attendee contacts found by email (`src/integrations/crm.ts`).
- Follow-up emails and deal-coaching output are stored on the meeting record
  (`GET /api/meetings/:id`) for human review; emails are never auto-sent (only
  optionally created as Gmail drafts).
