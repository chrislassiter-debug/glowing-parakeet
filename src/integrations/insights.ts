import { completeJSON } from '../goose/llm';
import { mockInsights } from '../goose/mocks';
import { GOOSE_LISTENING } from '../goose/philosophy';
import type { CallInsights } from '../types';

const SYSTEM = `You are a revenue-intelligence analyst (think Gong). Analyze the
meeting transcript and extract deal insights. Be strictly grounded in what was
said — do not invent objections, competitors, or commitments.

${GOOSE_LISTENING}

For the "unsaid" field, apply that listening: report what was conspicuously
absent or avoided in THIS transcript (unnamed decision makers, dodged money or
timeline questions, hedges, questions a serious buyer never asked). Each item
must point at a specific absence, not a generic checklist.

Respond with ONLY valid JSON, no markdown.`;

type RawInsights = Omit<CallInsights, 'generatedAt'>;

/** Scrub a transcript for deal insights (sentiment, objections, risks, etc.). */
export async function extractInsights(transcript: string, meetingTitle: string): Promise<CallInsights> {
  const raw = await completeJSON<RawInsights>({
    system: SYSTEM,
    mock: () => mockInsights(transcript),
    user: `Meeting: ${meetingTitle}

Transcript:
"""
${transcript}
"""

Return JSON with this exact shape:
{
  "sentiment": "positive" | "neutral" | "negative" | "mixed",
  "objections": string[],
  "competitors": string[],
  "risks": string[],
  "buyingSignals": string[],
  "nextSteps": string[],
  "unsaid": string[]
}`,
  });

  return {
    sentiment: raw.sentiment ?? 'neutral',
    objections: raw.objections ?? [],
    competitors: raw.competitors ?? [],
    risks: raw.risks ?? [],
    buyingSignals: raw.buyingSignals ?? [],
    nextSteps: raw.nextSteps ?? [],
    unsaid: raw.unsaid ?? [],
    generatedAt: new Date().toISOString(),
  };
}
