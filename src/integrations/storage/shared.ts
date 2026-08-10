import { createWriteStream } from 'node:fs';
import { stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { TrackedMeeting } from '../../types';

export interface ExportResult {
  destination: string;
  location: string;
}

/** A finished recording downloaded to local disk, ready to fan out to stores. */
export interface LocalRecording {
  path: string;
  size: number;
  fileName: string;
  meeting: TrackedMeeting;
}

export interface RecordingDestination {
  readonly name: string;
  /** True only when the destination has the config it needs. */
  isConfigured(): boolean;
  export(rec: LocalRecording): Promise<ExportResult>;
}

export function recordingFileName(meeting: TrackedMeeting): string {
  const safe = meeting.title.replace(/[^\w.-]+/g, '_').slice(0, 80) || 'meeting';
  const date = meeting.startTime.slice(0, 10);
  return `${date}_${safe}_${meeting.id.slice(0, 8)}.mp4`;
}

/** Download the (time-limited) Recall URL to a temp file exactly once. */
export async function downloadToTemp(meeting: TrackedMeeting, url: string): Promise<LocalRecording> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`failed to download recording: ${res.status}`);
  const path = join(tmpdir(), `recording-${randomUUID()}.mp4`);
  await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(path));
  const { size } = await stat(path);
  return { path, size, fileName: recordingFileName(meeting), meeting };
}

export async function cleanupTemp(rec: LocalRecording): Promise<void> {
  await unlink(rec.path).catch(() => undefined);
}
