# Aiuto — Architecture Decision: What to Build On

**Date:** 2026-08-10
**Scope:** PR #1 (`claude/meeting-bot-live-chat-lfik3`, "Goose meeting bot"), PR #2 (`claude/install-files-wizard-jq7b6r`, "install wizard"), and the documented-but-unbuilt platform architecture.
**Method:** Read every source file on both branches, installed dependencies, and ran both applications. Claims below marked *verified* were confirmed by executing the code, not by reading PR descriptions.

---

## TL;DR

**Build on PR #1 (Goose meeting bot).** It is the only codebase that implements Aiuto's actual product — live call co-pilot, post-call coaching, follow-up drafting, CRM writeback — and it does so against real vendor APIs (Recall.ai, Google Calendar/Gmail/Drive, Salesforce, HubSpot, S3, Dropbox, SharePoint) with clean, typed, modular code. What it lacks is the SaaS substrate: database, auth, multi-tenancy, per-tenant credentials, tests. That is well-understood commodity engineering you can hire for and bolt around it. PR #2 lacks the product itself and is architecturally the *opposite* of hosted SaaS (install-on-your-own-machine, single user by design) — do not merge it; salvage two ideas from it. The "third direction" (Python/FastAPI/Postgres, integration registry, 5 agents) **does not exist in this repository** — see the correction below — and adopting it would mean discarding ~3,100 lines of working domain logic to start from zero.

---

## Correction: the architecture docs are not on main

You described README.md and ARCHITECTURE.md on `main` as documenting a Python/FastAPI/Postgres design with an integration registry and 5 agents. **That is not what this repository contains.**

- `main` has exactly one commit and one file: a two-line README ("# glowing-parakeet / For Aiuto.live growth").
- The only `ARCHITECTURE.md` anywhere in the repo is `docs/ARCHITECTURE.md` on PR #2's branch, and it describes PR #2's *local Express server*, not a Python platform.
- I searched every branch and every commit in the repository's history for "FastAPI", "Postgres", and "integration registry": **zero matches**.
- The fourth remote branch (`claude/aiuto-soc2-compliance-7ocab2`, no PR) contains compliance material only — draft security policies, SOC 2/GDPR readiness checklists, an honest "not audited, not certified" status doc. Useful later; no architecture, no code.

So the FastAPI design either lives in another repo, a chat transcript, or your head. For this comparison I evaluate it as what it is here: **a described direction with zero lines of code in this repository**. If a written version exists elsewhere, nothing in it changes the recommendation (see section 5), but you should know you'd be choosing a document over two runnable codebases.

---

## 1. PR #1 — "Goose meeting bot" (`claude/meeting-bot-live-chat-lfik3`)

**What it is:** A Gong-style meeting-bot backend in TypeScript/Node/Express (~3,100 lines across 31 source files, plus a demo UI). Calendar sync finds external meetings, dispatches a Recall.ai bot to join Zoom/Meet/Teams calls, streams live transcripts to "Goose" (a WebSocket live chat grounded in the running transcript, with "spicy question" suggestions), and runs a post-call pipeline: recording export, AI notes, deal insights, persona-tailored follow-up email drafts, deal coaching, and CRM attachment.

### Actually working and verified

- **Compiles clean and CI exists.** `npm run typecheck` and `npm run build` pass (verified locally). A GitHub Actions workflow runs both on every PR. Strict TypeScript throughout.
- **The full product loop runs end-to-end.** Verified by running it: seeded the demo meeting, toggled recording off (`status: live_only`) and back on (`status: recording`), then ran `/finalize` — it produced a summary, action items, insights (sentiment/objections/risks/unsaid), a deal-coaching recommendation (`needs_discovery`) with layered discovery questions, and a group email plus 2 persona-tailored individual emails. A mock LLM backs all of this when `ANTHROPIC_API_KEY` is absent; real keys switch each integration live independently.
- **Real API clients, not stubs.** The Recall.ai client implements bot dispatch, start/stop media recording mid-call, leave, and recording-download lookup against the real REST API. Google Calendar OAuth (auth-URL flow, code exchange, refresh token), event listing, and conference-URL/external-attendee detection use `googleapis`. Salesforce logs a completed Task via the REST API; HubSpot creates a Note engagement and associates it to contacts found by email search; both are real HTTP implementations with correct field mappings (e.g., respecting Salesforce's 32k Description limit). Storage fan-out (local, Google Drive, S3 via AWS SDK, Dropbox, SharePoint via Microsoft Graph) downloads the recording once and exports to each configured destination, best-effort per destination.
- **Human-in-the-loop is respected where it matters.** Follow-up emails are only ever stored, or created as *Gmail drafts* for human review — there is no auto-send path anywhere in the code. This matches your outbound-approval requirement at the mechanism level (no approval *UI* exists yet).
- **The live path is genuinely designed for live use.** Anthropic streaming with prompt caching on system blocks, a fast model for live chat and a stronger model for notes, per-meeting rolling context capped at 400 segments, WebSocket rooms broadcasting transcript/status to connected clients.
- **The privacy toggle is real.** "Recording off" stops Recall's stored media *and* stops transcript persistence in the store, while Goose keeps answering from ephemeral in-memory context. Both enforcement points exist in code (`meetingStore.appendTranscript` gates on `recordingEnabled`; `botManager.setRecording` calls Recall's stop/start endpoints).

### Stubbed, mocked, or missing

- **Zero tests.** No test files, no test runner. CI is typecheck + build only. The demo mode is a manual walkthrough, not a test suite.
- **In-memory everything.** `MeetingStore` is a `Map`; all meetings, transcripts, notes, and drafts vanish on restart. The code's own comment says "swap for a database-backed implementation for production."
- **No auth at all.** Every HTTP endpoint and the WebSocket are unauthenticated. Anyone who can reach the port can list meetings, read transcripts, and trigger pipelines.
- **Single-account by construction.** One Google refresh token, one Recall key, one Salesforce token, one HubSpot token — all from env vars. No users, no orgs, no tenants. The Salesforce credential is a *static access token*, which expires in hours; there's no refresh flow (HubSpot's private-app token and Dropbox token have similar lifecycle gaps).
- **Webhook security is a placeholder.** Recall webhooks are gated by an optional shared-secret header; the code comment itself says production should verify Svix signatures.
- **Live integrations are unexercised.** The Recall/Calendar/CRM/storage clients are code-complete and correct-looking, but nothing in the repo proves they've run against the live services; there are no recorded fixtures or integration tests.
- **Product gaps vs. the Aiuto spec:** no pre-call briefings, no leadership rollups, no outreach drafting outside the post-call context, no approval/review UI, and no Gong/Salesloft/ZoomInfo/Clari/Outlook connectors (HubSpot, Salesforce, Gmail, generic webhook exist).

### Distance from a real multi-tenant SaaS

Meaningful but *additive*: Postgres + a tenant/user model, authn/authz, a per-tenant OAuth credential store with refresh, Svix verification, a job queue for the post-call pipeline, an approval UI, and a test suite. None of that requires re-architecting what's here — the connector interfaces (`CrmConnector`, `RecordingDestination`) are already the shape of an integration registry. Call it the substrate being absent while the product is present.

---

## 2. PR #2 — "Install wizard" (`claude/install-files-wizard-jq7b6r`)

**What it is:** A locally-installed Claude chat assistant (~1,000 lines of runtime JS plus installer scripts): an Express backend wrapping the Anthropic SDK, a no-build web client, a desktop launcher, an Expo/React Native mobile app that pairs over LAN with a 6-digit code, a cross-platform install wizard (consent → API key → config → `.env`), a hot-reloading persona file, and a "knowledge folder" the customer drops text files into for grounding.

### Actually working and verified

- **It boots and behaves as documented.** Verified by running it: `/health`, `/api/config`, and `/api/pair/new` all return correct responses; chat correctly returns 503 ("run the install wizard") when no API key is configured. Plain ES modules, three runtime dependencies, nothing to build.
- **The knowledge loader is thoughtfully built.** Recursive walk with depth cap, text-extension allowlist, per-file and total character budgets with truncation notes, mtime-based cache invalidation (live updates without restart), and a `dataScope=none` off switch. The assistant is instructed to cite the file it drew from.
- **Pairing is sensible for its context.** Loopback requests trusted; remote requests need a bearer token obtained by redeeming a short-lived one-time code that can only be created locally.
- **The wizard and docs are polished.** Honest privacy doc, a real testing guide, hidden key input, `.env` written with `0600` perms.

### Stubbed, mocked, or missing

- **The product isn't in it.** No meeting bot, no calendar, no transcription, no CRM, no briefings, no coaching, no outreach, no rollups. "Goose" does not exist here. It is a general-purpose local Claude chat with a persona file — the sales-assistant behavior is meant to come entirely from a prompt (`personas/aiuto.voice.md`, which is itself an explicit placeholder).
- **Zero tests, no CI.** The branch doesn't even have a workflow file.
- **Architecturally anti-SaaS.** One process per customer machine, config in a local `.env`, auth = "requests from localhost are trusted," knowledge = files on the local disk, tokens in process memory. Every one of those is the correct choice for a local tool and the wrong one for hosted multi-tenant. This isn't a gap to close; it's a different product category (on-prem personal assistant vs. hosted platform).

### Distance from a real multi-tenant SaaS

A rewrite. You would keep almost no code: the server is 150 lines of Express routing around the Anthropic SDK; the valuable parts are *concepts* (see "What to salvage"). Turning this into hosted multi-tenant SaaS means replacing the config system, the auth model, the storage model, the client delivery model, and adding the entire sales-domain feature set from scratch — at which point you've written PR #1 again.

---

## 3. The documented direction (Python/FastAPI/Postgres, integration registry, 5 agents)

**What's working and tested: nothing.** It has zero lines of code in this repository (and, per the correction above, zero lines of documentation in this repository either).

As a *shape*, it's roughly right — any credible endgame for Aiuto includes a real database, a tenant model, and an integration registry, and PR #1's roadmap converges on exactly that. But choosing it as the foundation means:

- Discarding ~3,100 lines of working, demo-able domain logic and rebuilding the Recall/calendar/CRM/storage integrations and the live streaming path from scratch in a second language.
- Betting the company's near-term momentum on a design that has never been run, before hiring the engineers who would run it.
- Splitting the stack: the live co-pilot (WebSockets, streaming token relay) is something Node does first-class, and the Anthropic TypeScript SDK is at parity with Python. There is no capability in the FastAPI plan that the current TypeScript stack can't express.
- "5 agents" is a product decomposition, not an architecture. PR #1 already implements three of the five as pipeline stages (live co-pilot, post-call coaching, outreach drafting); briefings and rollups are additional stages over the same data, in any language.

The registry and Postgres belong in the roadmap. The Python rewrite does not.

---

## 4. Head-to-head

| | PR #1 — Goose bot | PR #2 — Install wizard | FastAPI direction |
|---|---|---|---|
| Lines of code | ~3,100 TS (typed, modular) | ~1,000 JS + installer | 0 |
| Runs today | ✅ verified, full loop in demo mode | ✅ verified, chat shell only | ❌ |
| CI | typecheck + build | none | — |
| Tests | none | none | — |
| Core product features (briefing / live co-pilot / coaching / outreach / rollups) | 0 / ✅ / ✅ / ✅ (post-call) / 0 | none — persona prompt only | described only |
| Integrations implemented | Recall, Google Calendar/Gmail/Drive, Salesforce, HubSpot, S3, Dropbox, SharePoint, generic webhook | Anthropic API only | none |
| Persistence | in-memory (loses data on restart) | none (stateless chat) | — |
| Auth / tenancy | none / single-account env config | LAN pairing / single-machine by design | described only |
| Human-in-the-loop outbound | drafts only, never sends | n/a | described only |
| Fit to "hosted multi-tenant ERP-agnostic SaaS" | additive gap | opposite architecture | on paper only |

---

## 5. Recommendation

**Make PR #1 the foundation. Close PR #2 without merging. Treat the FastAPI direction as a roadmap sketch, not a plan.**

Why, without hedging:

1. **It's the only asset that contains the product.** Aiuto's pitch is the agentic sales loop. PR #1 has a working live co-pilot with real transcript grounding, a post-call intelligence pipeline, human-reviewed outreach drafts, and CRM writeback — runnable today, demo-able to a prospect today. PR #2 has a chat box; the FastAPI plan has nothing. Startups die from not shipping product, not from having started with the wrong ORM.

2. **The hard, differentiated engineering is done in the right shape.** Real-time transcript ingestion via Recall webhooks, ephemeral vs. persisted context separation (the recording toggle), streaming LLM relay over WebSockets, prompt-cached system blocks, split fast/strong models — that's the part that's hard to get right and it's already right. The missing pieces (Postgres, auth, tenancy, OAuth token vault, job queue, tests) are the most commoditized work in SaaS; every competent full-stack hire has built them before.

3. **"ERP-agnostic" is already structurally present.** `CrmConnector` and `RecordingDestination` are exactly the integration-registry pattern the paper architecture calls for, with three CRM implementations (Salesforce, HubSpot, generic webhook) and five storage backends proving the interface. Adding Gong/Salesloft/ZoomInfo/Clari/Outlook is adding implementations, not inventing an architecture.

4. **One language, one deployable, hireable stack.** TypeScript end to end (backend, future web frontend, mobile if you keep Expo) is the easiest possible hiring profile for a small team. A Python rewrite buys no capability and costs a quarter.

5. **The alternative costs are asymmetric.** Building the SaaS substrate around PR #1 is weeks of well-trodden work. Rebuilding PR #1's domain logic on either alternative is months of risky work that ends where you already are.

### What to salvage from PR #2

- **The knowledge folder, as a concept.** Per-tenant drop-in grounding corpus with budget-capped, cache-invalidated loading and "cite your source" prompting becomes the pre-call-briefing knowledge base. The loader logic (budgets, truncation notes, signatures) ports almost directly.
- **The persona-as-hot-reloadable-file pattern** → per-tenant configurable voice, stored in the DB instead of on disk.
- **The wizard's onboarding sensibility** (consent first, minimal questions, verify-without-spending-tokens) as the spec for the SaaS onboarding flow — the *UX*, not the code.
- Nothing else. The pairing system, installer scripts, desktop launcher, and mobile app serve the local-install model you're not pursuing.

### What to salvage from the FastAPI direction

The nouns: Postgres, tenant model, integration registry, and the five-agent product decomposition (pre-call briefing and leadership rollups are the two PR #1 doesn't have — both are new pipeline stages over data PR #1 already collects). Implement them in the PR #1 codebase.

### Also worth keeping

The unmerged `claude/aiuto-soc2-compliance-7ocab2` branch (draft policies, SOC 2/GDPR checklists, honest status doc) is a reasonable compliance starting point once there's a product to be compliant about — and note that PR #1's demo transcript has the rep claiming "We're SOC 2 Type II," which that branch correctly states is false. Fix the demo script before showing it to anyone.

### First five engineering moves after merging PR #1

1. Postgres behind the existing `MeetingStore` interface (it was designed to be swapped), plus users/orgs/tenants.
2. Authn/authz on HTTP + WebSocket (buy, don't build: Clerk/WorkOS/Auth0), and Svix verification on Recall webhooks.
3. Per-tenant OAuth credential store with refresh for Google/Salesforce/HubSpot (consider Nango or Paragon to buy the token lifecycle) — this is what makes it multi-tenant *and* kills the expiring-static-token problem.
4. A job queue (pg-boss/BullMQ) for the post-call pipeline, with retries — it's currently fire-and-forget in-process.
5. A test suite: unit tests around meeting detection, the recording-toggle privacy gate, and pipeline orchestration first; recorded-fixture integration tests for the vendor clients second. Then the approval UI for outbound drafts, then the briefing and rollup agents.

---

*Prepared from a full read of both PR branches, all remote branches, and repository history, with both applications built and executed locally. No code was changed in this pass.*
