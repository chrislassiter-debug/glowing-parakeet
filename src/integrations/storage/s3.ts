import { createReadStream } from 'node:fs';
import { S3Client } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { config } from '../../config/env';
import { createLogger } from '../../util/logger';
import type { ExportResult, LocalRecording, RecordingDestination } from './shared';

const log = createLogger('storage:s3');

export class S3Destination implements RecordingDestination {
  readonly name = 's3';

  isConfigured(): boolean {
    return Boolean(config.storage.s3.bucket);
  }

  async export(rec: LocalRecording): Promise<ExportResult> {
    const { bucket, region, prefix } = config.storage.s3;
    const key = `${prefix.replace(/\/?$/, '/')}${rec.fileName}`;
    const client = new S3Client({ region });

    // lib-storage streams a multipart upload, so large recordings are safe.
    const upload = new Upload({
      client,
      params: {
        Bucket: bucket,
        Key: key,
        Body: createReadStream(rec.path),
        ContentType: 'video/mp4',
      },
    });
    await upload.done();

    const location = `s3://${bucket}/${key}`;
    log.info(`uploaded to ${location}`);
    return { destination: this.name, location };
  }
}
