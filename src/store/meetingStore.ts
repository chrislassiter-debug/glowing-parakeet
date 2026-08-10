import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createLogger } from '../util/logger';
import type { TrackedMeeting, TranscriptSegment } from '../types';
import type { MeetingPersistence } from './persistence';

const log = createLogger('store');

export interface MeetingStoreEvents {
  'meeting:created': (meeting: TrackedMeeting) => void;
  'meeting:updated': (meeting: TrackedMeeting) => void;
  'transcript:segment': (meetingId: string, segment: TranscriptSegment) => void;
}

/**
 * Meeting store: a synchronous in-memory cache (the read path every caller
 * already uses) with write-through persistence. When persistence is attached
 * via `init`, every mutation is queued to Postgres in order and the cache is
 * hydrated from it on startup, so state survives restarts. Without
 * persistence (no DATABASE_URL — demo mode) it behaves exactly as the old
 * in-memory store.
 *
 * The cache-as-source-of-truth design assumes a single process. Running
 * multiple instances against one database needs read-through + cross-instance
 * invalidation — revisit before scaling out.
 */
export class MeetingStore extends EventEmitter {
  private byId = new Map<string, TrackedMeeting>();
  private botToMeeting = new Map<string, string>();
  private calendarToMeeting = new Map<string, string>();

  private persistence: MeetingPersistence | null = null;
  /** Serializes writes so upserts can never land out of order. */
  private writeQueue: Promise<void> = Promise.resolve();

  /** Attach persistence, create the schema, and hydrate the cache. */
  async init(persistence: MeetingPersistence | null): Promise<void> {
    this.persistence = persistence;
    if (!persistence) {
      log.warn('no DATABASE_URL configured — meetings are in-memory only and lost on restart');
      return;
    }
    await persistence.init();
    const meetings = await persistence.loadAll();
    for (const meeting of meetings) {
      this.byId.set(meeting.id, meeting);
      if (meeting.calendarEventId) this.calendarToMeeting.set(meeting.calendarEventId, meeting.id);
      if (meeting.botId) this.botToMeeting.set(meeting.botId, meeting.id);
    }
    log.info(`hydrated ${meetings.length} meeting(s) from Postgres`);
  }

  /** Wait for all queued writes to reach the database (shutdown/tests). */
  async flush(): Promise<void> {
    await this.writeQueue;
  }

  private enqueue(op: (p: MeetingPersistence) => Promise<void>, what: string): void {
    const p = this.persistence;
    if (!p) return;
    this.writeQueue = this.writeQueue.then(() =>
      op(p).catch((err) => log.error(`persistence write failed (${what})`, err)),
    );
  }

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
    this.enqueue((p) => p.upsertMeeting(meeting), `create ${meeting.id}`);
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
    this.enqueue((p) => p.upsertMeeting(updated), `update ${id}`);
    this.emit('meeting:updated', updated);
    return updated;
  }

  appendTranscript(id: string, segment: TranscriptSegment): void {
    const meeting = this.byId.get(id);
    if (!meeting) return;
    // Persist only while recording is enabled (privacy guarantee for live-only
    // mode) — the gate covers both the cache and the database.
    if (meeting.recordingEnabled) {
      meeting.transcript.push(segment);
      meeting.updatedAt = new Date().toISOString();
      this.enqueue((p) => p.appendSegment(id, segment), `segment ${id}`);
    }
    this.emit('transcript:segment', id, segment);
  }
}

export const meetingStore = new MeetingStore();
