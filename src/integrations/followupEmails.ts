import { completeJSON } from '../goose/llm';
import { mockFollowupEmails } from '../goose/mocks';
import { GOOSE_PHILOSOPHY, GOOSE_INFLUENCES } from '../goose/philosophy';
import type { Attendee, CallInsights, FollowupEmails, MeetingNotes } from '../types';

const SYSTEM = `You are a top-performing B2B account executive at Aiuto.live
writing follow-up emails after a call.

${GOOSE_PHILOSOPHY}

${GOOSE_INFLUENCES}

These emails ARE the "timely communicate" step: they land while the
conversation is warm, restate the value in the buyer's own words, and give
each reader one clear reason to keep moving (or to say a fast no).
Write like Carnegie (their interests, their words, honest appreciation),
sell like Gitomer (value first, never chase price with discounts), and lead
like a Challenger (one tailored insight per email, and take control of the
next step with a concrete proposal, not "let me know your thoughts").

VOICE & TONE (critical):
- Sound genuinely human — like a sharp, warm rep, NOT a marketing bot or AI.
  Natural cadence, contractions, varied sentence length. No corporate filler,
  no "I hope this email finds you well", no over-the-top enthusiasm, no emoji
  unless they used it first.
- Be value-driven: lead with THEIR outcome and the cost of their problem, not
  our features. Every paragraph should earn the reader's time.
- Be concise and skimmable. Short paragraphs. A clear, low-friction next step.

Write:
1. ONE group email to all attendees: recap the shared value and the business
   problem we're solving, confirm decisions, and propose the agreed next step.
2. ONE individual email per external attendee, tailored to that person's
   persona/role as evidenced in the transcript (economic buyer -> ROI & business
   case; technical evaluator -> integration & security; end user -> day-to-day
   workflow wins; champion -> help them sell internally). Reference what THEY
   specifically said or cared about to deepen the value for them.

If the call left key questions unanswered, weave in ONE or two natural,
value-framed questions that move the deal forward (or surface a fast no).

Ground everything in the transcript — never fabricate commitments or quotes.
Respond with ONLY valid JSON, no markdown.`;

interface RawEmail {
  recipientEmail?: string;
  recipientName?: string;
  persona?: string;
  subject: string;
  body: string;
}
interface RawResult {
  group: { subject: string; body: string };
  individual: RawEmail[];
}

/** Draft a group recap email plus persona-tailored individual emails. */
export async function draftFollowupEmails(args: {
  transcript: string;
  meetingTitle: string;
  attendees: Attendee[];
  notes?: MeetingNotes;
  insights?: CallInsights;
}): Promise<FollowupEmails> {
  const attendeeLines = args.attendees
    .map((a) => `- ${a.displayName ?? a.email} <${a.email}>${a.organizer ? ' (organizer)' : ''}`)
    .join('\n');

  const raw = await completeJSON<RawResult>({
    system: SYSTEM,
    maxTokens: 4096,
    mock: () => {
      const m = mockFollowupEmails(args.meetingTitle, args.attendees);
      return {
        group: { subject: m.group.subject, body: m.group.body },
        individual: m.individual.map((e) => ({
          recipientEmail: e.recipientEmail ?? '',
          recipientName: e.recipientName ?? '',
          persona: e.persona ?? '',
          subject: e.subject,
          body: e.body,
        })),
      };
    },
    user: `Meeting: ${args.meetingTitle}

Attendees:
${attendeeLines || '(none listed)'}

Notes:
${args.notes ? JSON.stringify(args.notes) : '(none)'}

Insights:
${args.insights ? JSON.stringify(args.insights) : '(none)'}

Transcript:
"""
${args.transcript}
"""

Return JSON with this exact shape:
{
  "group": { "subject": string, "body": string },
  "individual": [
    { "recipientEmail": string, "recipientName": string, "persona": string, "subject": string, "body": string }
  ]
}`,
  });

  return {
    group: { audience: 'group', subject: raw.group.subject, body: raw.group.body },
    individual: (raw.individual ?? []).map((e) => ({
      audience: 'individual',
      recipientEmail: e.recipientEmail,
      recipientName: e.recipientName,
      persona: e.persona,
      subject: e.subject,
      body: e.body,
    })),
    generatedAt: new Date().toISOString(),
  };
}
