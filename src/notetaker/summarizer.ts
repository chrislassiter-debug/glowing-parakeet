import { createLogger } from '../util/logger';
import { config } from '../config/env';
import { meetingStore } from '../store/meetingStore';
import { generateNotes } from '../goose/llm';
import type { MeetingNotes, TrackedMeeting } from '../types';

const log = createLogger('notetaker');

export function transcriptToText(meeting: TrackedMeeting): string {
  return meeting.transcript.map((s) => `${s.speaker}: ${s.text}`).join('\n');
}

/** Generate and persist AI notes for a meeting from its stored transcript. */
export async function summarizeMeeting(meetingId: string): Promise<MeetingNotes | null> {
  const meeting = meetingStore.get(meetingId);
  if (!meeting) return null;

  if (!config.features.goose) {
    log.warn('Goose/Anthropic not configured; skipping note generation');
    return null;
  }
  if (meeting.transcript.length === 0) {
    // Expected when the meeting ran in live-only mode (recording was off).
    log.info(`no stored transcript for ${meetingId}; nothing to summarize`);
    return null;
  }

  const result = await generateNotes(transcriptToText(meeting), meeting.title);
  const notes: MeetingNotes = {
    summary: result.summary,
    actionItems: result.actionItems,
    topics: result.topics,
    generatedAt: new Date().toISOString(),
  };
  meetingStore.update(meetingId, { notes });
  log.info(`generated notes for ${meetingId} (${notes.actionItems.length} action items)`);
  return notes;
}
