# Aiuto.live — agentic AI for sales teams

Aiuto puts an agent at every step of the sales motion: **Pre-Call** briefings,
the **Goose** live call co-pilot, **Coaching** after the call, **Outreach**
drafting, and **Leadership** rollups. This repository is the platform
foundation: a Gong-style meeting bot that syncs your Google Calendar,
auto-joins **external** meetings (Zoom / Google Meet / Teams) via
[Recall.ai](https://recall.ai), records + transcribes them, and powers Goose —
live chat that answers questions in real time during the call.

Recording can be **turned off mid-call** — the bot stays in the meeting and
Goose keeps answering live, but nothing is stored.

## The five agents — and what's actually built

Status is verified against the code in this repo, not the roadmap. See
[ARCHITECTURE.md](ARCHITECTURE.md) for the file-by-file map.

| Agent | What it does | Status |
| --- | --- | --- |
| **Goose** (live co-pilot) | Answers questions mid-call over WebSocket, grounded in the live transcript; 🌶️ button streams spicy tier-2/3 questions to ask in the next 30 seconds | ✅ Built (`src/goose/*`, `src/server/ws.ts`) |
| **Coaching** (post-call) | Deal insights (sentiment, objections, competitors, risks, buying signals, what was conspicuously *not* said) plus discovery gaps, layered 2nd/3rd-level questions, and an advance / keep-discovering / disqualify recommendation | ✅ Built (`src/integrations/{insights,dealCoach}.ts`) |
| **Outreach** (drafting) | Post-call follow-up emails: one group recap + persona-tailored individual emails, human voice, value-first. Stored for review, optionally created as **Gmail drafts** — there is no auto-send path anywhere in the code | ⚠️ Partially built — post-call follow-ups only (`src/integrations/{followupEmails,gmailDrafts}.ts`). No cold/sequence outreach. |
| **Pre-Call** (briefings) | Pre-meeting research brief on the account and attendees | ❌ Not built. Calendar sync tracks upcoming meetings, but no briefing is generated. |
| **Leadership** (rollups) | Pipeline and team-level summaries for managers | ❌ Not built. No code exists for this. |

Goose's voice is built on a core philosophy — *sales is the ability to
effectively and timely identify and communicate value* — plus distilled
teachings from Carnegie, Gitomer, and *The Challenger Sale*
(`src/goose/philosophy.ts`).

## What the platform does today

1. **Calendar sync** — polls Google Calendar, finds upcoming meetings with at
   least one attendee outside your domain, and tracks them (`src/calendar/*`).
2. **Auto-join** — a few minutes before start, dispatches a Recall.ai bot into
   the call (`src/bot/botManager.ts`, `src/recall/recallClient.ts`).
3. **Live transcription → Goose** — Recall streams the real-time transcript to
   our webhook; it feeds an in-memory rolling context that powers Goose over
   WebSocket (`src/webhooks/recallWebhooks.ts`, `src/goose/liveSession.ts`).
   Goose also reads a **drop-in knowledge folder** (`GOOSE_KNOWLEDGE_DIR`,
   default `./knowledge`): put account notes, call scripts, pricing, or
   battlecards there and he grounds live answers in them alongside the
   transcript, citing the file he used (`src/goose/knowledge.ts`).
4. **Recording toggle** — stored recording on/off at any time. Off =
   "live-only": bot stays, Goose works, nothing persisted. Enforced in two
   places: Recall's stop-recording API and the transcript store's persistence
   gate (`src/store/meetingStore.ts`).
5. **Post-call pipeline** (`src/integrations/postCall.ts`), each step
   best-effort so one failure never blocks the rest:
   - Export the recording to file storage: local, Google Drive, Amazon S3,
     Dropbox, or SharePoint/OneDrive (downloaded once, fanned out to each).
   - Generate AI notes (summary, action items, topics).
   - Coaching: insights + deal coaching (see table above).
   - Outreach: follow-up email drafts for human review.
   - Attach everything to the CRM — **Salesforce** (logs a completed Task) and
     **HubSpot** (creates a Note associated to attendee contacts) natively, or
     any CRM via the generic webhook connector (`src/integrations/crm.ts`).

## Integration status — real vs. mocked

Honest accounting; every row is verifiable in the file cited.

| Integration | Implementation | Exercised against the live service? |
| --- | --- | --- |
| Anthropic (Claude) | Real SDK, streaming, prompt-cached system blocks, fast model for live chat + stronger model for notes (`src/goose/llm.ts`) | Yes when `ANTHROPIC_API_KEY` is set; otherwise **a mock LLM** (`src/goose/mocks.ts`) produces realistic canned output |
| Recall.ai | Real REST client: bot dispatch, start/stop recording mid-call, leave, recording download (`src/recall/recallClient.ts`) | Code-complete, **not exercised live in this repo** — no integration tests or recorded fixtures |
| Google Calendar / Gmail / Drive | Real `googleapis` OAuth + API calls (`src/calendar/googleCalendar.ts`, `src/integrations/gmailDrafts.ts`, `src/integrations/storage/googleDrive.ts`) | Same — code-complete, not exercised live in this repo |
| Salesforce / HubSpot / webhook CRM | Real REST implementations (`src/integrations/crm.ts`) | Same |
| S3 / Dropbox / SharePoint storage | Real SDK/API implementations (`src/integrations/storage/*`) | Same |
| Gong, Salesloft, ZoomInfo, Clari, Outlook | — | **Not implemented.** No code exists. |

Every integration activates independently as soon as its credentials are set;
everything else stays in mock/demo mode and the app keeps working.

## Demo mode (zero credentials)

The full flow runs end-to-end without any API keys — the mock LLM provides
notes, insights, coaching, and email drafts so you can walk a stakeholder
through the whole product.

```bash
npm install
npm run build && npm start    # listens on :3000
# open http://localhost:3000, click "Load sample meeting"
```

From the UI you can toggle recording off (meeting flips to `live_only`), ask
Goose a question (streams a grounded reply), and generate the full post-call
output. The same flow over HTTP:

```bash
MID=$(curl -s -X POST localhost:3000/api/demo/seed | jq -r .id)
curl -s -X POST localhost:3000/api/meetings/$MID/recording -d '{"enabled":false}' -H 'content-type: application/json'
curl -s -X POST localhost:3000/api/meetings/$MID/finalize | jq '.followupEmails.group.subject, .coaching.recommendation'
```

> Note: the seeded demo transcript (`src/demo/seed.ts`) has the rep claiming
> SOC 2 Type II certification. **Aiuto is not audited or certified** (see the
> `claude/aiuto-soc2-compliance-7ocab2` branch for the honest status). Don't
> show the demo externally until that line is changed.

## Deploying

A multi-stage `Dockerfile` is included; drop the image into anything that runs
containers. Set env vars from `.env.example` for whichever integrations you
want live. CI (`.github/workflows/ci.yml`) runs typecheck + build on every PR
and push to main.

## Known gaps before production

Pulled from reviewer notes in the code and verified by inspection — this is a
single-tenant demo-grade deployment today, not a hosted multi-tenant SaaS:

- **In-memory storage.** All meetings, transcripts, notes, and drafts live in
  a `Map` and vanish on restart. The code says it itself: *"Swap for a
  database-backed implementation for production persistence"*
  (`src/store/meetingStore.ts`).
- **No authentication or tenancy.** Every HTTP endpoint and the WebSocket are
  unauthenticated; anyone who can reach the port can read transcripts and
  trigger pipelines. There is one Google account, one Recall key, one CRM
  token — all env vars, no users or orgs.
- **Webhook verification is a placeholder.** Recall webhooks accept an
  optional shared-secret header; per the in-code note, *"Production should
  verify Recall's Svix signature headers instead"*
  (`src/webhooks/recallWebhooks.ts`).
- **Static CRM credentials.** `SALESFORCE_ACCESS_TOKEN` is a short-lived token
  with no refresh flow (it expires in hours); HubSpot and Dropbox tokens are
  similarly static (`src/config/env.ts`).
- **No tests.** CI is typecheck + build only; there are zero test files.
- **No job queue.** The post-call pipeline is fired in-process and
  fire-and-forget (`void runPostCallPipeline(...)` in `src/bot/botManager.ts`);
  a crash mid-pipeline loses the work, and there are no retries.
- **No approval UI.** Outbound drafts are stored (or created as Gmail drafts)
  but there is no review/approve workflow surface yet.

The build order for closing these is in
[ARCHITECTURE_DECISION.md](ARCHITECTURE_DECISION.md).
