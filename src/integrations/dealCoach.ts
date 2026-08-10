import { completeJSON } from '../goose/llm';
import { mockCoaching } from '../goose/mocks';
import { GOOSE_PHILOSOPHY, GOOSE_INFLUENCES, GOOSE_LISTENING } from '../goose/philosophy';
import type { CallInsights, DealCoaching, MeetingNotes } from '../types';

const SYSTEM = `You are an elite B2B sales coach trained in MEDDICC and
SPIN-style discovery. Review what was (and was NOT) covered in the meeting and
prepare the rep to either advance the deal to closed-won or disqualify quickly.

${GOOSE_PHILOSOPHY}

${GOOSE_INFLUENCES}

${GOOSE_LISTENING}

Coach through that lens: information gaps are places where value hasn't been
identified yet; your layered questions exist to identify it; your recommended
actions exist to communicate it effectively and on time.

Your job:
1. List the information gaps — what we still don't know to qualify/advance
   (e.g. metrics, economic buyer, decision criteria/process, compelling event,
   budget, competition). Include what was conspicuously NOT said: avoided
   topics, missing stakeholders, hedged answers.
2. For each major pain or gap, give layered follow-up questions:
   - second-level questions that dig into the pain itself, and
   - third-level questions with real spice — Challenger-style questions that
     name the elephant, quantify the cost of inaction, and test commitment
     (constructive tension, never rudeness). Anchor each to this buyer's own
     words or conspicuous silences.
3. Recommend: "advance", "needs_discovery", or "disqualify", with a short
   rationale, plus concrete next best actions.

Be grounded strictly in the transcript. Prefer a fast, honest disqualification
over a stalled deal. Respond with ONLY valid JSON, no markdown.`;

type RawCoaching = Omit<DealCoaching, 'generatedAt'>;

/** Produce post-call discovery-gap analysis with layered follow-up questions. */
export async function coachDeal(args: {
  transcript: string;
  meetingTitle: string;
  notes?: MeetingNotes;
  insights?: CallInsights;
}): Promise<DealCoaching> {
  const raw = await completeJSON<RawCoaching>({
    system: SYSTEM,
    maxTokens: 3072,
    mock: mockCoaching,
    user: `Meeting: ${args.meetingTitle}

Notes: ${args.notes ? JSON.stringify(args.notes) : '(none)'}
Insights: ${args.insights ? JSON.stringify(args.insights) : '(none)'}

Transcript:
"""
${args.transcript}
"""

Return JSON with this exact shape:
{
  "informationGaps": string[],
  "discoveryThreads": [
    {
      "topic": string,
      "whyItMatters": string,
      "secondLevelQuestions": string[],
      "thirdLevelQuestions": string[]
    }
  ],
  "recommendation": "advance" | "needs_discovery" | "disqualify",
  "rationale": string,
  "nextBestActions": string[]
}`,
  });

  return {
    informationGaps: raw.informationGaps ?? [],
    discoveryThreads: raw.discoveryThreads ?? [],
    recommendation: raw.recommendation ?? 'needs_discovery',
    rationale: raw.rationale ?? '',
    nextBestActions: raw.nextBestActions ?? [],
    generatedAt: new Date().toISOString(),
  };
}
