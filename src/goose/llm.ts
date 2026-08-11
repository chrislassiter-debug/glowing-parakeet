import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config/env';
import { createLogger } from '../util/logger';
import { GOOSE_PHILOSOPHY, GOOSE_INFLUENCES, GOOSE_LISTENING } from './philosophy';
import { knowledgeSystemBlock } from './knowledge';

const log = createLogger('llm');

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!config.features.goose) {
    throw new Error('Anthropic is not configured (missing ANTHROPIC_API_KEY)');
  }
  if (!client) client = new Anthropic({ apiKey: config.anthropic.apiKey });
  return client;
}

const GOOSE_SYSTEM = `You are Goose, a real-time meeting copilot for Aiuto.live.
You are listening live to a sales/customer meeting and helping the user who
asked you a question. Be concise and immediately useful — this is live chat
during a call. Ground every answer in the transcript provided. If the
transcript does not contain the answer, say so briefly and offer your best
general guidance. Never invent quotes or commitments that were not said.

${GOOSE_PHILOSOPHY}

${GOOSE_INFLUENCES}

${GOOSE_LISTENING}

Apply it live: when the user asks how to respond or what to do next, anchor
your advice to value the buyer has already voiced (identify), suggest words
that connect it to their outcome (communicate), keep it usable in the next
30 seconds of the call (timely), and flag when the moment calls for a
discovery question instead of a pitch (effective). When you spot something
that was conspicuously NOT said, say so — and hand the rep the tier-2 or
tier-3 question that goes at it.`;

const NOTES_SYSTEM = `You are an expert meeting notetaker. Produce accurate,
concise notes strictly grounded in the transcript. Do not invent action items
or decisions that were not stated. Respond with ONLY valid JSON matching the
requested schema — no markdown, no commentary.`;

/** System blocks are cached so the prompt prefix is reused across turns. */
function cachedSystem(text: string): Anthropic.MessageCreateParams['system'] {
  return [{ type: 'text', text, cache_control: { type: 'ephemeral' } }];
}

/**
 * Goose's live-call system prompt: the persona, plus the operator's drop-in
 * reference material when present. The two are separate cache blocks so the
 * persona prefix stays cached even when the knowledge folder changes.
 */
function gooseSystem(): Anthropic.MessageCreateParams['system'] {
  const blocks: Anthropic.TextBlockParam[] = [
    { type: 'text', text: GOOSE_SYSTEM, cache_control: { type: 'ephemeral' } },
  ];
  const knowledge = knowledgeSystemBlock();
  if (knowledge) {
    blocks.push({ type: 'text', text: knowledge, cache_control: { type: 'ephemeral' } });
  }
  return blocks;
}

/** Stream a Goose live-chat reply token-by-token. */
export async function* streamGooseReply(args: {
  transcriptContext: string;
  question: string;
  meetingTitle: string;
}): AsyncGenerator<string> {
  if (!config.features.goose) {
    const { mockGooseReply } = await import('./mocks');
    yield* fakeStream(mockGooseReply(args.question, args.transcriptContext));
    return;
  }

  const userContent = `Meeting: ${args.meetingTitle}

Live transcript so far:
"""
${args.transcriptContext || '(no transcript captured yet)'}
"""

Question from the user: ${args.question}`;

  const stream = getClient().messages.stream({
    model: config.anthropic.gooseModel,
    max_tokens: 1024,
    system: gooseSystem(),
    messages: [{ role: 'user', content: userContent }],
  });

  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      yield event.delta.text;
    }
  }
}

async function* fakeStream(text: string): AsyncGenerator<string> {
  for (const word of text.split(/(\s+)/)) {
    yield word;
    await new Promise((r) => setTimeout(r, 20));
  }
}

/**
 * Stream 2-3 spicy tier-2/3 questions the rep can ask RIGHT NOW, grounded in
 * the live transcript — including what has conspicuously not been said.
 */
export async function* streamSpicySuggestions(args: {
  transcriptContext: string;
  meetingTitle: string;
}): AsyncGenerator<string> {
  if (!config.features.goose) {
    const { mockSpicySuggestions } = await import('./mocks');
    yield* fakeStream(mockSpicySuggestions(args.transcriptContext));
    return;
  }

  const userContent = `Meeting: ${args.meetingTitle}

Live transcript so far:
"""
${args.transcriptContext || '(no transcript captured yet)'}
"""

The rep wants help RIGHT NOW. Give:
1. One line on what is conspicuously NOT being said in this call so far.
2. Two or three spicy tier-2/3 questions the rep can ask in the next
   30 seconds, each grounded in something this buyer said (or avoided).
   Quote the buyer's own words where it sharpens the question.
Keep it tight — the rep is reading this mid-call.`;

  const stream = getClient().messages.stream({
    model: config.anthropic.gooseModel,
    max_tokens: 768,
    system: gooseSystem(),
    messages: [{ role: 'user', content: userContent }],
  });

  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      yield event.delta.text;
    }
  }
}

export interface NotesResult {
  summary: string;
  actionItems: string[];
  topics: string[];
}

/** Generate post-meeting notes / action items from a full transcript. */
export async function generateNotes(transcript: string, meetingTitle: string): Promise<NotesResult> {
  if (!config.features.goose) {
    const { mockNotes } = await import('./mocks');
    return mockNotes(transcript, meetingTitle);
  }
  const res = await getClient().messages.create({
    model: config.anthropic.notesModel,
    max_tokens: 2048,
    system: cachedSystem(NOTES_SYSTEM),
    messages: [
      {
        role: 'user',
        content: `Meeting title: ${meetingTitle}

Transcript:
"""
${transcript}
"""

Return JSON with this exact shape:
{"summary": string, "actionItems": string[], "topics": string[]}`,
      },
    ],
  });

  const text = res.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');

  try {
    const parsed = JSON.parse(stripFences(text)) as NotesResult;
    return {
      summary: parsed.summary ?? '',
      actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems : [],
      topics: Array.isArray(parsed.topics) ? parsed.topics : [],
    };
  } catch (err) {
    log.warn('failed to parse notes JSON; returning raw summary', err);
    return { summary: text, actionItems: [], topics: [] };
  }
}

function stripFences(s: string): string {
  return s
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
}

/**
 * Run a one-shot completion expecting JSON output and parse it. When the
 * Anthropic key is missing, returns the `mock` factory output so the demo
 * pipeline still produces realistic content end-to-end.
 */
export async function completeJSON<T>(args: {
  system: string;
  user: string;
  model?: string;
  maxTokens?: number;
  mock?: () => T;
}): Promise<T> {
  if (!config.features.goose) {
    if (!args.mock) throw new Error('Anthropic is not configured and no mock provided');
    return args.mock();
  }
  const res = await getClient().messages.create({
    model: args.model ?? config.anthropic.notesModel,
    max_tokens: args.maxTokens ?? 2048,
    system: cachedSystem(args.system),
    messages: [{ role: 'user', content: args.user }],
  });
  const text = res.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return JSON.parse(stripFences(text)) as T;
}
