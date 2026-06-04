import { completeJSON } from '../goose/llm';
import { mockInsights } from '../goose/mocks';
import type { CallInsights } from '../types';

const SYSTEM = `You are a revenue-intelligence analyst (think Gong). Analyze the
meeting transcript and extract deal insights. Be strictly grounded in what was
said — do not invent objections, competitors, or commitments. Respond with ONLY
valid JSON, no markdown.`;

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
  "nextSteps": string[]
}`,
  });

  return {
    sentiment: raw.sentiment ?? 'neutral',
    objections: raw.objections ?? [],
    competitors: raw.competitors ?? [],
    risks: raw.risks ?? [],
    buyingSignals: raw.buyingSignals ?? [],
    nextSteps: raw.nextSteps ?? [],
    generatedAt: new Date().toISOString(),
  };
}
