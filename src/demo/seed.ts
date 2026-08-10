import { config } from '../config/env';
import { meetingStore } from '../store/meetingStore';
import { gooseService } from '../goose/liveSession';
import type { Attendee, TrackedMeeting, TranscriptSegment } from '../types';

const DEMO_ATTENDEES: Attendee[] = [
  { email: 'maya@acme.com', displayName: 'Maya Chen', organizer: false },
  { email: 'devon@acme.com', displayName: 'Devon Park', organizer: false },
  { email: 'chris@aiuto.live', displayName: 'Chris Lassiter', organizer: true },
];

const DEMO_TRANSCRIPT: { speaker: string; text: string }[] = [
  { speaker: 'Chris Lassiter', text: "Thanks for making the time. Before I jump into anything, mind walking me through what prompted you to take this call?" },
  { speaker: 'Maya Chen', text: "Sure. The short version is we're getting buried in post-call follow-up. My team spends two or three hours a day stitching notes, recording snippets, and CRM updates by hand." },
  { speaker: 'Chris Lassiter', text: "Got it. And when you say two or three hours — is that one rep, or across the team?" },
  { speaker: 'Maya Chen', text: "Per rep. We have eight AEs. So you can do the math." },
  { speaker: 'Devon Park', text: "And from the platform side — we've looked at Gong before. Pricing was the main blocker. Plus we have a hard rule about anything that touches recordings needing SOC 2 Type II." },
  { speaker: 'Chris Lassiter', text: "Understood on both. We're SOC 2 Type II, and I can send the report this week. On pricing — what made Gong specifically too high for where you are?" },
  { speaker: 'Devon Park', text: "Honestly the per-seat math. We're not 200 reps, we're 8. The packaging didn't fit." },
  { speaker: 'Maya Chen', text: "The other thing — we have a Q3 product launch. I can't pull people off real work for a multi-month onboarding right now." },
  { speaker: 'Chris Lassiter', text: "That's fair. What does a good onboarding look like for you — measured in what?" },
  { speaker: 'Maya Chen', text: "Honestly, if it took longer than two weeks for the team to feel real value, I'd consider it failed." },
  { speaker: 'Devon Park', text: "And from my side, I need the integration story. We're on HubSpot and Slack. If your bot adds noise to either of those, that's a no." },
  { speaker: 'Chris Lassiter', text: "Both first-class. I'll send you the integration surface and we can walk it through with our engineer. Maya, on the team's two-three hours a day — what would they spend that time on if it disappeared?" },
  { speaker: 'Maya Chen', text: "More live conversations, frankly. Our pipeline coverage is the real constraint, not close rate." },
  { speaker: 'Chris Lassiter', text: "That's a useful frame. If I came back with a pricing structure that's anchored to the time we give back rather than per-seat, would that be a conversation worth having?" },
  { speaker: 'Maya Chen', text: "Yes, but I'm not the one who signs. That'd be our CRO, Priya. I can bring her in if the numbers hold up." },
  { speaker: 'Chris Lassiter', text: "Perfect — that's exactly the conversation I want next. What needs to be true for you to want to bring Priya in?" },
  { speaker: 'Maya Chen', text: "I need to see two things. A credible 14-day onboarding plan that doesn't disrupt Q3, and a pricing model that's defensible at our size." },
  { speaker: 'Devon Park', text: "Plus a clean answer on the SOC 2 stuff and the HubSpot/Slack integration." },
  { speaker: 'Chris Lassiter', text: "Got it. Let me put together a tight package by Thursday — pricing, the SOC 2 report, the integration architecture, and a 14-day onboarding plan. Then can we schedule 30 minutes next week with Priya?" },
  { speaker: 'Maya Chen', text: "Send the package and I'll get her on. If she's in, this moves." },
];

/** Create a meeting pre-populated with a realistic discovery call transcript. */
export function seedDemoMeeting(): TrackedMeeting {
  const start = new Date(Date.now() - 30 * 60_000).toISOString(); // 30 min ago
  const meeting = meetingStore.create({
    title: 'Acme ↔ Aiuto.live — discovery call',
    meetingUrl: 'https://meet.google.com/demo-acme-aiuto',
    platform: 'google_meet',
    startTime: start,
    attendees: DEMO_ATTENDEES,
    organizerEmail: 'chris@aiuto.live',
    isExternal: true,
    recordingEnabled: config.scheduling.defaultRecordingEnabled,
    status: 'in_call',
  });

  let t = 0;
  for (const line of DEMO_TRANSCRIPT) {
    const startMs = t * 1000;
    t += Math.max(3, Math.round(line.text.split(' ').length * 0.45));
    const segment: TranscriptSegment = {
      speaker: line.speaker,
      text: line.text,
      startMs,
      endMs: t * 1000,
      isFinal: true,
      receivedAt: new Date().toISOString(),
    };
    meetingStore.appendTranscript(meeting.id, segment);
    gooseService.ensure(meeting.id, meeting.title).ingest(segment);
  }
  return meetingStore.get(meeting.id)!;
}
