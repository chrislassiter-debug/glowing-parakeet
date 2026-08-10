# Aiuto — Architecture (as built)

This document describes what is **actually on `main`**: a TypeScript / Node.js
/ Express service (~3,100 lines across 31 source files). It replaces earlier
drafts that described a Python/FastAPI/Postgres platform — that design was
never built in this repository. Where something is mocked, stubbed, or absent,
this document says so. For why this codebase was chosen as the foundation, see
[ARCHITECTURE_DECISION.md](ARCHITECTURE_DECISION.md).

## Stack

- **Runtime:** Node.js 22, TypeScript (strict), Express 4, `ws` WebSockets
- **LLM:** Anthropic SDK — streaming, prompt-cached system blocks; a fast
  model for Goose live chat (`GOOSE_MODEL`) and a stronger model for post-call
  work (`NOTES_MODEL`), both configurable (`src/config/env.ts`)
- **Persistence:** Postgres via `pg` when `DATABASE_URL` is set
  (`src/store/persistence.ts`): meetings in a `meetings` table (JSONB payload
  + indexed `bot_id`/`calendar_event_id`), transcript segments append-only in
  `transcript_segments`. The in-memory `Map` in `MeetingStore` remains the
  synchronous read cache; every mutation is written through on an ordered
  queue, and the cache rehydrates from Postgres on startup. Without
  `DATABASE_URL` the store is in-memory only (demo mode, lost on restart).
  Single-process assumption: scaling to multiple instances needs read-through
  + cross-instance invalidation first.
- **Deploy:** multi-stage `Dockerfile`; CI (`.github/workflows/ci.yml`) runs
  `tsc --noEmit`, the unit tests (`tsx --test`), and a build on every PR and
  push to main. Coverage today: the store (write-through, hydration, the
  recording-off privacy gate) and Svix verification — the vendor clients and
  pipeline are still untested.

## System flow

```
Google Calendar ──► calendarSync ──► botManager ──► Recall.ai (bot joins call)
                                          │
Recall webhooks ──► recallWebhooks ───────┤
   (transcript, status)                   ▼
                                    meetingStore ──► Goose live chat (WebSocket /ws)
                                          │
                       call ends ──► postCall pipeline
                                          ├─ storage (Drive/S3/Dropbox/SharePoint/local)
                                          ├─ notetaker (summary, action items, topics)
                                          ├─ insights (Coaching: deal intelligence)
                                          ├─ dealCoach (Coaching: gaps + questions)
                                          ├─ followupEmails + gmailDrafts (Outreach)
                                          └─ crm (Salesforce / HubSpot / webhook)
```

1. `calendarSync` polls Google Calendar on an interval (default 300s), keeps
   only events with a conferencing URL and at least one attendee outside
   `INTERNAL_DOMAINS`, and tracks them in the store.
2. Within the join-lead window, `botManager.dispatchBot` creates a Recall.ai
   bot configured with `realtime_endpoints` so transcript events stream to
   `/webhooks/recall` regardless of whether stored recording is on.
3. Webhook transcript segments go two places: the store (persisted **only if
   recording is enabled** — the privacy gate in `meetingStore.appendTranscript`)
   and the per-meeting `GooseLiveSession` (always, in-memory only, rolling
   window of 400 finalized segments).
4. Clients connect to `/ws?meetingId=…` and get transcript/status broadcasts;
   `ask` and `suggest` messages stream Goose's reply token-by-token.
5. On `call_ended`, the post-call pipeline runs each stage best-effort:
   recording export fan-out, notes, insights, follow-up drafts (optionally as
   Gmail drafts — never sent), deal coaching, CRM attachment.

## The agents, mapped to code

| Agent | Where it lives | Reality check |
| --- | --- | --- |
| **Goose** | `src/goose/liveSession.ts` (rolling context), `src/goose/llm.ts` (streaming + prompt caching), `src/goose/philosophy.ts` (voice), `src/server/ws.ts` (transport) | Built and runnable |
| **Coaching** | `src/integrations/insights.ts` (sentiment, objections, competitors, risks, buying signals, "unsaid"), `src/integrations/dealCoach.ts` (gaps, layered questions, recommendation) | Built; post-call only |
| **Outreach** | `src/integrations/followupEmails.ts` (group + persona-tailored drafts), `src/integrations/gmailDrafts.ts` (drafts in the synced Gmail account) | Post-call follow-ups only. Human-in-the-loop by construction: drafts are stored or created as Gmail drafts; **no send path exists** |
| **Pre-Call** | — | **Not built.** No briefing code exists |
| **Leadership** | — | **Not built.** No rollup code exists |

## Module map

| Area | Files | Notes |
| --- | --- | --- |
| Config | `src/config/env.ts` | All config from env vars; feature flags derive from key presence (`features.recall/calendar/goose`) |
| Calendar | `src/calendar/{googleCalendar,calendarSync,meetingDetector}.ts` | Real `googleapis` OAuth (auth-URL + code exchange + refresh token), event listing, Zoom/Meet/Teams URL extraction, external-attendee detection |
| Meeting bot | `src/recall/recallClient.ts`, `src/bot/botManager.ts` | Real Recall REST client: dispatch, start/stop media recording mid-call, leave, recording download URL. Status webhook drives the meeting state machine |
| Store | `src/store/{meetingStore,persistence}.ts` | In-memory read cache + EventEmitter with write-through Postgres persistence (`DATABASE_URL`); hydrates on startup. In-memory only when no database is configured |
| Live chat | `src/server/ws.ts`, `src/goose/*` | WebSocket rooms per meeting; streams Goose replies and 🌶️ suggestions |
| Post-call | `src/integrations/postCall.ts` and the files it orchestrates | Fire-and-forget from `botManager` (`void runPostCallPipeline`); no queue, no retries |
| Storage export | `src/integrations/storage/{index,shared,local,googleDrive,s3,dropbox,sharepoint}.ts` | Registry pattern; download once, fan out to each configured destination, best-effort per destination |
| CRM | `src/integrations/crm.ts` | `CrmConnector` interface with three implementations: Salesforce (completed Task via REST, respects the 32k Description limit), HubSpot (Note engagement + contact association by email search), generic webhook |
| HTTP API | `src/server/app.ts` | Meetings CRUD-ish, recording toggle, dispatch/leave/finalize, calendar sync trigger, Google OAuth setup flow, demo seed, transcript simulator |
| Webhooks | `src/webhooks/{recallWebhooks,svix}.ts` | Svix signature verification over the raw body when `RECALL_WEBHOOK_SECRET` (whsec_…) is set — required in production. `RECALL_WEBHOOK_DEV_SECRET` is a plain shared-secret fallback marked LOCAL DEV ONLY; with neither set, webhooks are unauthenticated (demo mode, warned at startup) |
| Demo | `src/demo/seed.ts`, `src/goose/mocks.ts`, `public/index.html`, `demo/standalone-demo.html` | Seeded discovery-call transcript + mock LLM make the whole loop run with zero credentials |

## What's real vs. mocked

- **Mocked whenever `ANTHROPIC_API_KEY` is unset:** all LLM output — Goose
  replies, suggestions, notes, insights, coaching, emails — comes from
  `src/goose/mocks.ts` (realistic canned content, word-by-word fake
  streaming). Real key → real Claude calls, per-integration, no code change.
- **Simulated on demand:** `/api/demo/seed` creates a meeting with a canned
  transcript; `/api/meetings/:id/simulate-transcript` injects segments without
  Recall traffic.
- **Real implementations, unproven live:** Recall, Google (Calendar/Gmail/
  Drive), Salesforce, HubSpot, S3, Dropbox, SharePoint clients are genuine API
  code, but nothing in the repo (tests, fixtures, CI) demonstrates a run
  against the live services.
- **Verified by execution:** typecheck, build, server boot, demo seed,
  recording toggle (`live_only` ↔ `recording`), and the full finalize pipeline
  producing notes/insights/coaching/emails in mock mode.

## Tenancy and security model (current state)

Single-tenant, single-account, trusted-network. Concretely:

- One Google refresh token, one Recall key, one Anthropic key, one CRM
  credential — all process-wide env vars. No users, orgs, or per-tenant data
  separation of any kind.
- **No authentication** on any HTTP endpoint or the WebSocket.
- Webhook ingress requires a valid Svix signature once
  `RECALL_WEBHOOK_SECRET` is set; without it (demo mode) it is open, and the
  `RECALL_WEBHOOK_DEV_SECRET` shared-secret path is local-dev only.
- Salesforce uses a static short-lived access token (no refresh flow);
  HubSpot/Dropbox tokens are static long-lived secrets in env.

This is fine for a demo box behind a firewall and unacceptable for hosted
SaaS — it is the primary gap between what exists and the multi-tenant product.

## Known gaps before production

Each item traces to an in-code note or a verified absence:

1. **Multi-instance storage.** Postgres persistence exists (write-through
   behind the original store interface), but the in-memory cache is the read
   path, which assumes one process — add read-through + invalidation, plus a
   users/orgs/tenants model, before scaling out.
2. **AuthN/AuthZ.** Add authentication to the HTTP API and WebSocket; scope
   every read/write to a tenant.
3. **Per-tenant credentials.** Move Google/Salesforce/HubSpot/Dropbox tokens
   out of env into a per-tenant OAuth store with refresh handling — this also
   fixes the expiring Salesforce token.
4. **Job queue.** Move the post-call pipeline out of fire-and-forget
   in-process execution into a queue with retries.
5. **Broader tests.** The store and Svix verification are unit-tested;
   meeting detection, pipeline orchestration, and the vendor clients
   (recorded fixtures) are not.
6. **Approval UI.** Drafts exist; a human review/approve surface does not.
7. **Demo honesty.** `src/demo/seed.ts` includes a false SOC 2 Type II claim;
   fix before external demos.
