import type { Attendee, CallInsights, DealCoaching, FollowupEmails, MeetingNotes } from '../types';

/**
 * Canned, realistic-looking outputs used when ANTHROPIC_API_KEY is not set.
 * Lets the full post-call demo flow run end-to-end without external services.
 * These are NOT used when Anthropic is configured.
 */

function firstLines(transcript: string, n: number): string {
  return transcript.split('\n').filter(Boolean).slice(0, n).join(' ');
}

function speakers(transcript: string): string[] {
  const seen = new Set<string>();
  for (const line of transcript.split('\n')) {
    const m = line.match(/^([^:]+):/);
    if (m) seen.add(m[1]!.trim());
  }
  return [...seen];
}

export function mockNotes(transcript: string, meetingTitle: string): Omit<MeetingNotes, 'generatedAt'> {
  const preview = firstLines(transcript, 4) || meetingTitle;
  return {
    summary: `${meetingTitle}: discovery and qualification call. ${preview.slice(0, 220)}${preview.length > 220 ? '…' : ''}`,
    actionItems: [
      'Send pricing breakdown and ROI model by end of week',
      'Share SOC 2 report and security questionnaire response',
      'Schedule a 30-minute technical demo with the integrations team',
    ],
    topics: ['Pricing & packaging', 'Security & compliance', 'Onboarding timeline', 'Integration scope'],
  };
}

export function mockInsights(transcript: string): Omit<CallInsights, 'generatedAt'> {
  return {
    sentiment: 'mixed',
    objections: [
      'Pricing higher than expected for this stage',
      'Concerned about onboarding time given a Q3 launch',
    ],
    competitors: speakers(transcript).length ? ['Gong', 'Chorus'] : [],
    risks: ['No confirmed economic buyer in the room', 'Decision timeline not yet anchored'],
    buyingSignals: [
      'Asked for customer references in their segment',
      'Volunteered the current pain in their workflow',
    ],
    nextSteps: [
      'Deliver pricing + ROI model',
      'Walk through SOC 2 controls with their security lead',
      'Confirm the decision committee and timeline',
    ],
    unsaid: [
      'The economic buyer (CRO) was referenced but never asked a question — her actual priorities are unknown',
      'Nobody asked about contract terms or implementation cost, which a buyer close to a decision would',
      'Budget range was never discussed — the pricing objection may be a proxy for no allocated budget',
      'No compelling event was volunteered; the Q3 launch was framed as a reason to wait, not to move',
    ],
  };
}

export function mockCoaching(): Omit<DealCoaching, 'generatedAt'> {
  return {
    informationGaps: [
      'Economic buyer not yet identified',
      'Compelling event / decision timeline not confirmed',
      'Budget range not validated',
      'Success metrics / definition of done not agreed',
    ],
    discoveryThreads: [
      {
        topic: 'Quantify the cost of the current workflow gap',
        whyItMatters:
          'Pricing concerns evaporate when the business cost of inaction is concrete and shared.',
        secondLevelQuestions: [
          'How many hours per week does the team currently spend stitching this together manually?',
          'What does that translate to across the broader org — who else feels it?',
        ],
        thirdLevelQuestions: [
          'If we keep this status quo through Q4, what is the realistic dollar impact?',
          'Who is the one person whose KPIs move the most when we fix this?',
        ],
      },
      {
        topic: 'Anchor the decision process and economic buyer',
        whyItMatters:
          'A stalled deal usually means we never met the person who signs the cheque.',
        secondLevelQuestions: [
          'Walk me through how a tool like ours has been bought there before — who was involved?',
          'Aside from yourself, who needs to see value before this is approved?',
        ],
        thirdLevelQuestions: [
          'If we both agreed today this was the right fit, what is the fastest realistic path to a signed agreement?',
          'What would have to be true for your CFO to fast-track this?',
        ],
      },
    ],
    recommendation: 'needs_discovery',
    rationale:
      'Real interest and a credible champion, but no economic buyer or compelling event surfaced yet. One more focused discovery call should advance or disqualify quickly.',
    nextBestActions: [
      'Send a tight 5-slide value brief tailored to their workflow',
      'Propose a 30-min working session with the economic buyer + champion',
      'If the buyer cannot meet within 10 days, downgrade the deal and revisit Q4',
    ],
  };
}

export function mockFollowupEmails(
  meetingTitle: string,
  attendees: Attendee[],
): Omit<FollowupEmails, 'generatedAt'> {
  const externals = attendees.filter((a) => a.email && !a.organizer);
  const group = {
    audience: 'group' as const,
    subject: `Quick recap & next step — ${meetingTitle}`,
    body: `Hi all,

Thanks for the time today. A short recap so we're aligned:

- The biggest pain you raised is the time your team loses stitching the current workflow together — and the visibility you're missing across it.
- We talked through pricing, SOC 2, and a realistic onboarding path that wouldn't disrupt your Q3 launch.
- Agreed next step: I'll send a pricing breakdown plus our SOC 2 report by Thursday, and we'll line up a 30-min technical session with your integrations lead.

One question I want to put on your radar before we meet again: if we both agreed this was the right fit, what's the fastest realistic path to a decision on your side? It'll help us shape the next conversation around your timing rather than ours.

Talk soon,
Aiuto`,
  };

  const individual = externals.slice(0, 2).map((a, i) => ({
    audience: 'individual' as const,
    recipientEmail: a.email,
    recipientName: a.displayName,
    persona: i === 0 ? 'Economic buyer' : 'Technical evaluator',
    subject:
      i === 0
        ? `${a.displayName?.split(' ')[0] ?? 'Hi'} — sharper ROI view on what we discussed`
        : `${a.displayName?.split(' ')[0] ?? 'Hi'} — integration & security follow-up`,
    body:
      i === 0
        ? `Hi ${a.displayName?.split(' ')[0] ?? 'there'},

You mentioned the broader org feels this too, not just your team. I want to make sure the next conversation we have is squarely about the business case — not features.

Before we meet, two quick things:
1) A one-page view of the cost-of-status-quo using the numbers you shared. If they're off, that's useful — it sharpens the case either way.
2) Two references in your segment who were in your exact spot 6 months ago.

If the fit is right, the goal is a fast yes. If it isn't, I'd rather find that out together quickly and not waste your time.

— Aiuto`
        : `Hi ${a.displayName?.split(' ')[0] ?? 'there'},

Thanks for the sharp questions on the integration surface and SOC 2 — exactly the things I'd want to pin down in your seat.

Sending three things today:
- SOC 2 Type II report + our standard security questionnaire response
- A short architecture diagram for the two integration points you flagged
- A 30-min slot to walk it through with our engineer who owns that surface

The onboarding plan we sketched leaves your Q3 launch untouched; want to confirm that's still the constraint or if it has moved.

— Aiuto`,
  }));

  return { group, individual };
}

export function mockSpicySuggestions(context: string): string {
  const lastLine = context.split('\n').filter(Boolean).pop() ?? '';
  const anchor = lastLine ? `Anchoring off the last thing said ("${lastLine.slice(0, 120)}"):\n\n` : '';
  return `${anchor}What's NOT being said: nobody has named who signs, what it costs to do nothing, or a date. That silence is the deal risk.

Spicy questions you can ask right now:

1. (Tier 2 — dig at the pain) "You've described the hours this costs your team — what have those hours actually cost the business this quarter, in pipeline or in dollars?"

2. (Tier 3 — name the elephant) "It sounds like everyone in this room is bought in, but the person who owns the budget isn't here. Is that the real risk to this moving?"

3. (Tier 3 — test commitment) "If this call goes exactly how you hoped, what happens next on your side — and by when?"

Ask one, then be quiet. The silence after a spicy question is where the real answer lives.`;
}

export function mockGooseReply(question: string, context: string): string {
  const lastLine = context.split('\n').filter(Boolean).pop() ?? '';
  const grounded = lastLine ? `Based on what was just said ("${lastLine.slice(0, 140)}"), ` : '';
  return `${grounded}here's a quick read on "${question.slice(0, 100)}": the job right now is to identify and communicate value while the moment is warm. Acknowledge their concern in their words, then tie it to the outcome they already told you they want — business impact, not features. A useful next question: "If we both agreed this was the right fit, what would the fastest path to a decision look like?" — it surfaces process and stakeholders without pressuring, and tells you fast whether the value case is real.`;
}
