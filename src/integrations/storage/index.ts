import { config } from '../../config/env';
import { createLogger } from '../../util/logger';
import type { TrackedMeeting } from '../../types';
import { downloadToTemp, cleanupTemp, type ExportResult, type RecordingDestination } from './shared';
import { LocalFileDestination } from './local';
import { GoogleDriveDestination } from './googleDrive';
import { S3Destination } from './s3';
import { DropboxDestination } from './dropbox';
import { SharePointDestination } from './sharepoint';

const log = createLogger('storage');

const REGISTRY: Record<string, RecordingDestination> = {
  local: new LocalFileDestination(),
  gdrive: new GoogleDriveDestination(),
  s3: new S3Destination(),
  dropbox: new DropboxDestination(),
  sharepoint: new SharePointDestination(),
};

export function activeDestinations(): RecordingDestination[] {
  return config.storage.destinations
    .map((name) => REGISTRY[name])
    .filter((d): d is RecordingDestination => {
      if (!d) return false;
      if (!d.isConfigured()) {
        log.warn(`destination "${d.name}" is selected but not fully configured; skipping`);
        return false;
      }
      return true;
    });
}

/**
 * Download the finished recording once, then fan it out to every configured
 * destination. Each destination is best-effort so one failure never blocks the
 * others. Returns the successful exports.
 */
export async function exportRecording(meeting: TrackedMeeting, downloadUrl: string): Promise<ExportResult[]> {
  const destinations = activeDestinations();
  if (destinations.length === 0) return [];

  const rec = await downloadToTemp(meeting, downloadUrl);
  const results: ExportResult[] = [];
  try {
    for (const dest of destinations) {
      try {
        results.push(await dest.export(rec));
      } catch (err) {
        log.error(`destination "${dest.name}" failed`, err);
      }
    }
  } finally {
    await cleanupTemp(rec);
  }
  return results;
}

export type { ExportResult, RecordingDestination } from './shared';
