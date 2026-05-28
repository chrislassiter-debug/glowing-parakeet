import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { config } from '../config/env';
import { createLogger } from '../util/logger';
import type { TrackedMeeting } from '../types';

const log = createLogger('storage');

export interface ExportResult {
  destination: string;
  location: string;
}

export interface RecordingDestination {
  readonly name: string;
  export(meeting: TrackedMeeting, downloadUrl: string): Promise<ExportResult>;
}

function fileName(meeting: TrackedMeeting): string {
  const safe = meeting.title.replace(/[^\w.-]+/g, '_').slice(0, 80) || 'meeting';
  const date = meeting.startTime.slice(0, 10);
  return `${date}_${safe}_${meeting.id.slice(0, 8)}.mp4`;
}

async function fetchStream(url: string): Promise<Readable> {
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`failed to download recording: ${res.status}`);
  }
  return Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]);
}

class LocalFileDestination implements RecordingDestination {
  readonly name = 'local';

  async export(meeting: TrackedMeeting, downloadUrl: string): Promise<ExportResult> {
    const dir = resolve(config.storage.localDir);
    await mkdir(dir, { recursive: true });
    const path = join(dir, fileName(meeting));
    await pipeline(await fetchStream(downloadUrl), createWriteStream(path));
    log.info(`saved recording to ${path}`);
    return { destination: this.name, location: path };
  }
}

class GoogleDriveDestination implements RecordingDestination {
  readonly name = 'gdrive';

  async export(meeting: TrackedMeeting, downloadUrl: string): Promise<ExportResult> {
    const auth = new OAuth2Client(
      config.google.clientId,
      config.google.clientSecret,
      config.google.redirectUri,
    );
    auth.setCredentials({ refresh_token: config.google.refreshToken });
    const drive = google.drive({ version: 'v3', auth });

    const res = await drive.files.create({
      requestBody: {
        name: fileName(meeting),
        parents: config.storage.driveFolderId ? [config.storage.driveFolderId] : undefined,
      },
      media: { mimeType: 'video/mp4', body: await fetchStream(downloadUrl) },
      fields: 'id,webViewLink',
    });

    const location = res.data.webViewLink ?? `drive://${res.data.id}`;
    log.info(`uploaded recording to Google Drive: ${location}`);
    return { destination: this.name, location };
  }
}

const REGISTRY: Record<string, RecordingDestination> = {
  local: new LocalFileDestination(),
  gdrive: new GoogleDriveDestination(),
};

export function activeDestinations(): RecordingDestination[] {
  return config.storage.destinations
    .map((name) => REGISTRY[name])
    .filter((d): d is RecordingDestination => Boolean(d));
}

/** Export a finished recording to every configured destination. */
export async function exportRecording(
  meeting: TrackedMeeting,
  downloadUrl: string,
): Promise<ExportResult[]> {
  const results: ExportResult[] = [];
  for (const dest of activeDestinations()) {
    try {
      results.push(await dest.export(meeting, downloadUrl));
    } catch (err) {
      log.error(`destination "${dest.name}" failed`, err);
    }
  }
  return results;
}
