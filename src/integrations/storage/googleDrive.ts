import { createReadStream } from 'node:fs';
import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { config } from '../../config/env';
import { createLogger } from '../../util/logger';
import type { ExportResult, LocalRecording, RecordingDestination } from './shared';

const log = createLogger('storage:gdrive');

export class GoogleDriveDestination implements RecordingDestination {
  readonly name = 'gdrive';

  isConfigured(): boolean {
    return config.features.calendar; // reuses the Google OAuth credentials
  }

  async export(rec: LocalRecording): Promise<ExportResult> {
    const auth = new OAuth2Client(
      config.google.clientId,
      config.google.clientSecret,
      config.google.redirectUri,
    );
    auth.setCredentials({ refresh_token: config.google.refreshToken });
    const drive = google.drive({ version: 'v3', auth });

    const res = await drive.files.create({
      requestBody: {
        name: rec.fileName,
        parents: config.storage.driveFolderId ? [config.storage.driveFolderId] : undefined,
      },
      media: { mimeType: 'video/mp4', body: createReadStream(rec.path) },
      fields: 'id,webViewLink',
    });

    const location = res.data.webViewLink ?? `drive://${res.data.id}`;
    log.info(`uploaded to Google Drive: ${location}`);
    return { destination: this.name, location };
  }
}
