import { completeJSON } from '../goose/llm';
import type { Attendee, CallInsights, FollowupEmails, MeetingNotes } from '../types';

const SYSTEM = `You are an expert B2B sales follow-up writer for Aiuto.live.
Using the meeting transcript, notes, and insights, write follow-up emails.

Write:
1. ONE group email to all attendees: recap shared value, decisions, and agreed
   next steps. Warm, concise, skimmable.
2. ONE individual email per external attendee, tailored to that person's
   persona/role as evidenced in the transcript (e.g. economic buyer -> ROI &
   business case; technical evaluator -> integration & security; end user ->
   day-to-day workflow wins). Reference what THEY specifically said or cared
   about to deepen the value for them.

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
