import { copyFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { config } from '../../config/env';
import { createLogger } from '../../util/logger';
import type { ExportResult, LocalRecording, RecordingDestination } from './shared';

const log = createLogger('storage:local');

export class LocalFileDestination implements RecordingDestination {
  readonly name = 'local';

  isConfigured(): boolean {
    return true;
  }

  async export(rec: LocalRecording): Promise<ExportResult> {
    const dir = resolve(config.storage.localDir);
    await mkdir(dir, { recursive: true });
    const dest = join(dir, rec.fileName);
    await copyFile(rec.path, dest);
    log.info(`saved recording to ${dest}`);
    return { destination: this.name, location: dest };
  }
}
