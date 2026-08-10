export interface RecallBot {
  id: string;
  status?: { code?: string; message?: string };
  meeting_url?: string;
  bot_name?: string;
}

export interface CreateBotOptions {
  meetingUrl: string;
  botName: string;
  /**
   * Webhook URL Recall posts real-time transcript events to. This stream powers
   * Goose and is kept alive even when stored media recording is turned off.
   */
  realtimeWebhookUrl: string;
  /** Capture stored audio/video media. When false, only the live transcript runs. */
  recordMedia: boolean;
  /** Arbitrary correlation data echoed back on webhooks. */
  metadata?: Record<string, string>;
}

// Recall real-time transcript webhook payloads.
export interface RecallTranscriptWord {
  text: string;
  start_timestamp?: { relative?: number };
  end_timestamp?: { relative?: number };
}

export interface RecallTranscriptEvent {
  event: string; // "transcript.data" | "transcript.partial_data"
  data: {
    data: {
      words: RecallTranscriptWord[];
      participant?: { id?: number; name?: string | null };
    };
    realtime_endpoint?: { id?: string };
    transcript?: { id?: string };
    bot?: { id: string; metadata?: Record<string, string> };
  };
}

export interface RecallStatusEvent {
  event: string; // "bot.status_change"
  data: {
    bot?: { id: string; metadata?: Record<string, string> };
    status?: { code: string; sub_code?: string | null; message?: string | null };
    data?: { status?: { code: string } };
  };
}
