import { open } from 'node:fs/promises';
import { config } from '../../config/env';
import { createLogger } from '../../util/logger';
import type { ExportResult, LocalRecording, RecordingDestination } from './shared';

const log = createLogger('storage:sharepoint');
const GRAPH = 'https://graph.microsoft.com/v1.0';
const SIMPLE_LIMIT = 4 * 1024 * 1024; // 4 MiB
const CHUNK = 5 * 1024 * 1024; // 5 MiB (a multiple of 320 KiB, as Graph requires)

export class SharePointDestination implements RecordingDestination {
  readonly name = 'sharepoint';

  isConfigured(): boolean {
    const s = config.storage.sharepoint;
    return Boolean(s.tenantId && s.clientId && s.clientSecret && s.driveId);
  }

  async export(rec: LocalRecording): Promise<ExportResult> {
    const s = config.storage.sharepoint;
    const token = await this.getToken();
    const itemPath = `${s.folder.replace(/^\/|\/$/g, '')}/${rec.fileName}`;
    const base = `${GRAPH}/drives/${s.driveId}/root:/${encodeURI(itemPath)}`;

    const file = await open(rec.path, 'r');
    try {
      const webUrl =
        rec.size <= SIMPLE_LIMIT
          ? await this.simpleUpload(file, rec.size, base, token)
          : await this.sessionUpload(file, rec.size, base, token);
      log.info(`uploaded to SharePoint/OneDrive: ${webUrl}`);
      return { destination: this.name, location: webUrl };
    } finally {
      await file.close();
    }
  }

  private async getToken(): Promise<string> {
    const s = config.storage.sharepoint;
    const res = await fetch(`https://login.microsoftonline.com/${s.tenantId}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: s.clientId,
        client_secret: s.clientSecret,
        grant_type: 'client_credentials',
        scope: 'https://graph.microsoft.com/.default',
      }),
    });
    if (!res.ok) throw new Error(`Graph token request failed: ${res.status}`);
    return ((await res.json()) as { access_token: string }).access_token;
  }

  private async simpleUpload(
    file: Awaited<ReturnType<typeof open>>,
    size: number,
    base: string,
    token: string,
  ): Promise<string> {
    const buf = Buffer.alloc(size);
    await file.read(buf, 0, size, 0);
    const res = await fetch(`${base}:/content`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'video/mp4' },
      body: new Uint8Array(buf),
    });
    if (!res.ok) throw new Error(`Graph upload failed: ${res.status} ${await res.text()}`);
    return ((await res.json()) as { webUrl?: string }).webUrl ?? base;
  }

  private async sessionUpload(
    file: Awaited<ReturnType<typeof open>>,
    size: number,
    base: string,
    token: string,
  ): Promise<string> {
    const created = await fetch(`${base}:/createUploadSession`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'rename' } }),
    });
    if (!created.ok) throw new Error(`Graph createUploadSession failed: ${created.status}`);
    const { uploadUrl } = (await created.json()) as { uploadUrl: string };

    let offset = 0;
    while (offset < size) {
      const len = Math.min(CHUNK, size - offset);
      const buf = Buffer.alloc(len);
      await file.read(buf, 0, len, offset);
      const res = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Length': String(len),
          'Content-Range': `bytes ${offset}-${offset + len - 1}/${size}`,
        },
        body: new Uint8Array(buf),
      });
      if (!res.ok) throw new Error(`Graph chunk upload failed: ${res.status} ${await res.text()}`);
      offset += len;
      if (offset >= size) {
        const done = (await res.json()) as { webUrl?: string };
        return done.webUrl ?? base;
      }
    }
    return base;
  }
}
