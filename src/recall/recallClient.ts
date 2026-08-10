import { config } from '../config/env';
import { createLogger } from '../util/logger';
import type { CreateBotOptions, RecallBot } from './types';

const log = createLogger('recall');

export class RecallError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = 'RecallError';
  }
}

/**
 * Thin client over the Recall.ai bot API. Real-time transcription is configured
 * via `realtime_endpoints` so the transcript keeps streaming to Goose
 * independently of whether stored media recording is on.
 */
export class RecallClient {
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey = config.recall.apiKey,
    region = config.recall.region,
  ) {
    this.baseUrl = `https://${region}.recall.ai/api/v1`;
  }

  get enabled(): boolean {
    return Boolean(this.apiKey);
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.enabled) {
      throw new RecallError('Recall.ai is not configured (missing RECALL_API_KEY)', 0);
    }
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Token ${this.apiKey}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
    const text = await res.text();
    const body = text ? safeJson(text) : undefined;
    if (!res.ok) {
      log.error(`${init.method ?? 'GET'} ${path} -> ${res.status}`, body);
      throw new RecallError(`Recall request failed: ${res.status}`, res.status, body);
    }
    return body as T;
  }

  /** Dispatch a bot to join a meeting. */
  async createBot(opts: CreateBotOptions): Promise<RecallBot> {
    const recordingConfig: Record<string, unknown> = {
      // Real-time transcription stream that powers Goose live chat.
      transcript: { provider: { meeting_captions: {} } },
      realtime_endpoints: [
        {
          type: 'webhook',
          url: opts.realtimeWebhookUrl,
          events: ['transcript.data', 'transcript.partial_data'],
        },
      ],
    };
    if (opts.recordMedia) {
      // Stored audio+video artifact (the durable "recording" the notetaker keeps).
      recordingConfig.video_mixed_layout = 'speaker_view';
    }

    return this.request<RecallBot>('/bot/', {
      method: 'POST',
      body: JSON.stringify({
        meeting_url: opts.meetingUrl,
        bot_name: opts.botName,
        recording_config: recordingConfig,
        metadata: opts.metadata ?? {},
      }),
    });
  }

  async getBot(botId: string): Promise<RecallBot> {
    return this.request<RecallBot>(`/bot/${botId}/`);
  }

  /**
   * Stop the stored media recording while leaving the bot in the call and the
   * real-time transcript stream running. This is the "turn off recording, keep
   * Goose live" path.
   */
  async stopMediaRecording(botId: string): Promise<void> {
    await this.request(`/bot/${botId}/stop_recording/`, { method: 'POST' });
  }

  /** Resume stored media recording on a bot that is still in the call. */
  async startMediaRecording(botId: string): Promise<void> {
    await this.request(`/bot/${botId}/start_recording/`, {
      method: 'POST',
      body: JSON.stringify({
        recording_config: { video_mixed_layout: 'speaker_view' },
      }),
    });
  }

  /** Remove the bot from the call entirely. */
  async leaveCall(botId: string): Promise<void> {
    await this.request(`/bot/${botId}/leave_call/`, { method: 'POST' });
  }

  /**
   * Best-effort lookup of the stored recording's download URL once a call has
   * finished. Recall exposes time-limited media URLs on the bot's recordings.
   */
  async getRecordingDownloadUrl(botId: string): Promise<string | null> {
    const bot = await this.request<Record<string, unknown>>(`/bot/${botId}/`);
    const recordings = (bot.recordings as RecordingLike[] | undefined) ?? [];
    for (const rec of recordings) {
      const url =
        rec?.media_shortcuts?.video_mixed?.data?.download_url ??
        rec?.media_shortcuts?.video?.data?.download_url ??
        rec?.video_url ??
        null;
      if (url) return url;
    }
    return null;
  }
}

interface RecordingLike {
  video_url?: string;
  media_shortcuts?: {
    video_mixed?: { data?: { download_url?: string } };
    video?: { data?: { download_url?: string } };
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export const recallClient = new RecallClient();
