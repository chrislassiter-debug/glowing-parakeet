import { Pool } from 'pg';
import { createLogger } from '../util/logger';
import type { TrackedMeeting, TranscriptSegment } from '../types';

const log = createLogger('persistence');

/**
 * Durable storage behind the in-memory MeetingStore. The store stays the
 * synchronous source of truth for reads; every mutation is written through
 * here, and `loadAll` rebuilds the cache on startup.
 */
export interface MeetingPersistence {
  init(): Promise<void>;
  loadAll(): Promise<TrackedMeeting[]>;
  upsertMeeting(meeting: TrackedMeeting): Promise<void>;
  appendSegment(meetingId: string, segment: TranscriptSegment): Promise<void>;
  close(): Promise<void>;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meetings (
  id                TEXT PRIMARY KEY,
  bot_id            TEXT,
  calendar_event_id TEXT,
  -- Full TrackedMeeting minus the transcript (segments live in their own table).
  data              JSONB NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL,
  updated_at        TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS meetings_bot_id_idx ON meetings (bot_id) WHERE bot_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS meetings_calendar_event_id_idx ON meetings (calendar_event_id) WHERE calendar_event_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS transcript_segments (
  id         BIGSERIAL PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings (id) ON DELETE CASCADE,
  segment    JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transcript_segments_meeting_id_idx ON transcript_segments (meeting_id, id);
`;

export class PostgresPersistence implements MeetingPersistence {
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString, max: 5 });
    this.pool.on('error', (err) => log.error('idle client error', err));
  }

  async init(): Promise<void> {
    await this.pool.query(SCHEMA);
    log.info('Postgres schema ready');
  }

  async loadAll(): Promise<TrackedMeeting[]> {
    const meetings = await this.pool.query<{ data: Omit<TrackedMeeting, 'transcript'> }>(
      'SELECT data FROM meetings',
    );
    const segments = await this.pool.query<{ meeting_id: string; segment: TranscriptSegment }>(
      'SELECT meeting_id, segment FROM transcript_segments ORDER BY id',
    );
    const byMeeting = new Map<string, TranscriptSegment[]>();
    for (const row of segments.rows) {
      let list = byMeeting.get(row.meeting_id);
      if (!list) {
        list = [];
        byMeeting.set(row.meeting_id, list);
      }
      list.push(row.segment);
    }
    return meetings.rows.map((row) => ({
      ...row.data,
      transcript: byMeeting.get(row.data.id) ?? [],
    }));
  }

  async upsertMeeting(meeting: TrackedMeeting): Promise<void> {
    const { transcript: _transcript, ...data } = meeting;
    await this.pool.query(
      `INSERT INTO meetings (id, bot_id, calendar_event_id, data, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET
         bot_id = EXCLUDED.bot_id,
         calendar_event_id = EXCLUDED.calendar_event_id,
         data = EXCLUDED.data,
         updated_at = EXCLUDED.updated_at`,
      [meeting.id, meeting.botId ?? null, meeting.calendarEventId ?? null, data, meeting.createdAt, meeting.updatedAt],
    );
  }

  async appendSegment(meetingId: string, segment: TranscriptSegment): Promise<void> {
    await this.pool.query('INSERT INTO transcript_segments (meeting_id, segment) VALUES ($1, $2)', [
      meetingId,
      segment,
    ]);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
