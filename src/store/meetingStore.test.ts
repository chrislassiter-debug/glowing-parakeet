import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MeetingStore } from './meetingStore';
import type { MeetingPersistence } from './persistence';
import type { TrackedMeeting, TranscriptSegment } from '../types';

function segment(text: string): TranscriptSegment {
  return { speaker: 'Maya', text, startMs: 0, endMs: 0, isFinal: true, receivedAt: new Date().toISOString() };
}

function meetingInput() {
  return {
    title: 'Test call',
    meetingUrl: 'https://meet.google.com/test',
    platform: 'google_meet' as const,
    startTime: new Date().toISOString(),
    attendees: [],
    isExternal: true,
    recordingEnabled: true,
  };
}

class FakePersistence implements MeetingPersistence {
  upserts: TrackedMeeting[] = [];
  segments: { meetingId: string; segment: TranscriptSegment }[] = [];
  preloaded: TrackedMeeting[] = [];

  async init(): Promise<void> {}
  async loadAll(): Promise<TrackedMeeting[]> {
    return this.preloaded;
  }
  async upsertMeeting(meeting: TrackedMeeting): Promise<void> {
    // Mirror PostgresPersistence: meeting rows never carry the transcript.
    this.upserts.push(structuredClone({ ...meeting, transcript: [] }));
  }
  async appendSegment(meetingId: string, seg: TranscriptSegment): Promise<void> {
    this.segments.push({ meetingId, segment: seg });
  }
  async close(): Promise<void> {}
}

test('works without persistence (demo mode)', async () => {
  const store = new MeetingStore();
  await store.init(null);
  const m = store.create(meetingInput());
  assert.ok(store.get(m.id));
  store.appendTranscript(m.id, segment('hello'));
  assert.equal(store.get(m.id)!.transcript.length, 1);
});

test('writes through creates, updates, and segments in order', async () => {
  const fake = new FakePersistence();
  const store = new MeetingStore();
  await store.init(fake);

  const m = store.create(meetingInput());
  store.update(m.id, { status: 'in_call' });
  store.appendTranscript(m.id, segment('hello'));
  await store.flush();

  assert.equal(fake.upserts.length, 2);
  assert.equal(fake.upserts[0]!.status, 'scheduled');
  assert.equal(fake.upserts[1]!.status, 'in_call');
  assert.equal(fake.segments.length, 1);
  assert.equal(fake.segments[0]!.segment.text, 'hello');
  // Meeting rows never carry the transcript — segments have their own table.
  assert.deepEqual(fake.upserts[1]!.transcript, []);
});

test('recording-off privacy gate: segment reaches neither cache nor database', async () => {
  const fake = new FakePersistence();
  const store = new MeetingStore();
  await store.init(fake);

  const m = store.create({ ...meetingInput(), recordingEnabled: false });
  let liveEvents = 0;
  store.on('transcript:segment', () => (liveEvents += 1));
  store.appendTranscript(m.id, segment('secret line'));
  await store.flush();

  assert.equal(store.get(m.id)!.transcript.length, 0, 'not in cache');
  assert.equal(fake.segments.length, 0, 'not in database');
  assert.equal(liveEvents, 1, 'still emitted live for Goose');
});

test('hydrates cache and lookup indexes from persistence on init', async () => {
  const fake = new FakePersistence();
  const seeded = new MeetingStore();
  await seeded.init(fake);
  const m = seeded.create({ ...meetingInput(), calendarEventId: 'cal-1' });
  seeded.update(m.id, { botId: 'bot-1' });
  seeded.appendTranscript(m.id, segment('persisted line'));
  await seeded.flush();

  fake.preloaded = [
    { ...fake.upserts[fake.upserts.length - 1]!, transcript: fake.segments.map((s) => s.segment) },
  ];
  const restored = new MeetingStore();
  await restored.init(fake);

  assert.ok(restored.get(m.id), 'by id');
  assert.equal(restored.getByBotId('bot-1')?.id, m.id, 'by bot id');
  assert.equal(restored.getByCalendarEventId('cal-1')?.id, m.id, 'by calendar event id');
  assert.equal(restored.get(m.id)!.transcript[0]!.text, 'persisted line');
});

test('a failing persistence write never breaks the request path', async () => {
  const fake = new FakePersistence();
  fake.upsertMeeting = async () => {
    throw new Error('db down');
  };
  const store = new MeetingStore();
  await store.init(fake);

  const m = store.create(meetingInput());
  store.update(m.id, { status: 'in_call' });
  await store.flush(); // must not reject

  assert.equal(store.get(m.id)!.status, 'in_call', 'cache still serves reads');
});
