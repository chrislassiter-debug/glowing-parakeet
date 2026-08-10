import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { TrackedMeeting, TranscriptSegment } from '../types';

export interface MeetingStoreEvents {
  'meeting:created': (meeting: TrackedMeeting) => void;
  'meeting:updated': (meeting: TrackedMeeting) => void;
  'transcript:segment': (meetingId: string, segment: TranscriptSegment) => void;
}

/**
 * In-memory store of tracked meetings. Swap for a database-backed implementation
 * for production persistence; the public surface is intentionally small.
 */
export class MeetingStore extends EventEmitter {
  private byId = new Map<string, TrackedMeeting>();
  private botToMeeting = new Map<string, string>();
  private calendarToMeeting = new Map<string, string>();

  create(
    input: Omit<TrackedMeeting, 'id' | 'createdAt' | 'updatedAt' | 'transcript' | 'status'> &
      Partial<Pick<TrackedMeeting, 'status' | 'transcript'>>,
  ): TrackedMeeting {
    const now = new Date().toISOString();
    const meeting: TrackedMeeting = {
      ...input,
      id: randomUUID(),
      status: input.status ?? 'scheduled',
      transcript: input.transcript ?? [],
      createdAt: now,
      updatedAt: now,
    };
    this.byId.set(meeting.id, meeting);
    if (meeting.calendarEventId) this.calendarToMeeting.set(meeting.calendarEventId, meeting.id);
    if (meeting.botId) this.botToMeeting.set(meeting.botId, meeting.id);
    this.emit('meeting:created', meeting);
    return meeting;
  }

  get(id: string): TrackedMeeting | undefined {
    return this.byId.get(id);
  }

  getByBotId(botId: string): TrackedMeeting | undefined {
    const id = this.botToMeeting.get(botId);
    return id ? this.byId.get(id) : undefined;
  }

  getByCalendarEventId(eventId: string): TrackedMeeting | undefined {
    const id = this.calendarToMeeting.get(eventId);
    return id ? this.byId.get(id) : undefined;
  }

  list(): TrackedMeeting[] {
    return [...this.byId.values()].sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  update(id: string, patch: Partial<TrackedMeeting>): TrackedMeeting | undefined {
    const existing = this.byId.get(id);
    if (!existing) return undefined;
    const updated: TrackedMeeting = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    this.byId.set(id, updated);
    if (updated.botId) this.botToMeeting.set(updated.botId, id);
    this.emit('meeting:updated', updated);
    return updated;
  }

  appendTranscript(id: string, segment: TranscriptSegment): void {
    const meeting = this.byId.get(id);
    if (!meeting) return;
    // Persist only while recording is enabled (privacy guarantee for live-only mode).
    if (meeting.recordingEnabled) {
      meeting.transcript.push(segment);
      meeting.updatedAt = new Date().toISOString();
    }
    this.emit('transcript:segment', id, segment);
  }
}

export const meetingStore = new MeetingStore();
