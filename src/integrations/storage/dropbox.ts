import { open } from 'node:fs/promises';
import { config } from '../../config/env';
import { createLogger } from '../../util/logger';
import type { ExportResult, LocalRecording, RecordingDestination } from './shared';

const log = createLogger('storage:dropbox');
const CHUNK = 8 * 1024 * 1024; // 8 MiB
const CONTENT = 'https://content.dropboxapi.com/2';
const API = 'https://api.dropboxapi.com/2';

export class DropboxDestination implements RecordingDestination {
  readonly name = 'dropbox';

  isConfigured(): boolean {
    return Boolean(config.storage.dropbox.accessToken);
  }

  async export(rec: LocalRecording): Promise<ExportResult> {
    const token = config.storage.dropbox.accessToken;
    const path = `${config.storage.dropbox.folder.replace(/\/?$/, '')}/${rec.fileName}`;
    const auth = { Authorization: `Bearer ${token}` };

    const file = await open(rec.path, 'r');
    try {
      if (rec.size <= CHUNK) {
        const { buffer } = await file.read(Buffer.alloc(rec.size), 0, rec.size, 0);
        await contentCall('/files/upload', auth, { path, mode: 'add', autorename: true, mute: true }, buffer);
      } else {
        await this.uploadSession(file, rec.size, path, auth);
      }
    } finally {
      await file.close();
    }

    const location = await createSharedLink(path, auth);
    log.info(`uploaded to Dropbox: ${location}`);
    return { destination: this.name, location };
  }

  private async uploadSession(
    file: Awaited<ReturnType<typeof open>>,
    size: number,
    path: string,
    auth: Record<string, string>,
  ): Promise<void> {
    let offset = 0;
    const first = await readChunk(file, offset, Math.min(CHUNK, size));
    const start = await contentCall<{ session_id: string }>(
      '/files/upload_session/start',
      auth,
      { close: false },
      first,
    );
    offset += first.length;
    const sessionId = start.session_id;

    while (offset < size) {
      const chunk = await readChunk(file, offset, Math.min(CHUNK, size - offset));
      const isLast = offset + chunk.length >= size;
      if (isLast) {
        await contentCall(
          '/files/upload_session/finish',
          auth,
          { cursor: { session_id: sessionId, offset }, commit: { path, mode: 'add', autorename: true } },
          chunk,
        );
      } else {
        await contentCall('/files/upload_session/append_v2', auth, { cursor: { session_id: sessionId, offset }, close: false }, chunk);
      }
      offset += chunk.length;
    }
  }
}

async function readChunk(file: Awaited<ReturnType<typeof open>>, offset: number, length: number): Promise<Buffer> {
  const buf = Buffer.alloc(length);
  await file.read(buf, 0, length, offset);
  return buf;
}

async function contentCall<T = unknown>(
  path: string,
  auth: Record<string, string>,
  apiArg: unknown,
  body: Buffer,
): Promise<T> {
  const res = await fetch(`${CONTENT}${path}`, {
    method: 'POST',
    headers: { ...auth, 'Dropbox-API-Arg': JSON.stringify(apiArg), 'Content-Type': 'application/octet-stream' },
    body: new Uint8Array(body),
  });
  if (!res.ok) throw new Error(`Dropbox ${path} failed: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : {}) as T;
}

async function createSharedLink(path: string, auth: Record<string, string>): Promise<string> {
  const res = await fetch(`${API}/sharing/create_shared_link_with_settings`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  });
  if (res.ok) {
    const data = (await res.json()) as { url?: string };
    if (data.url) return data.url;
  }
  return `dropbox:${path}`;
}
