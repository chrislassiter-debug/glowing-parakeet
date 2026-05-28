import { config } from '../config/env';
import { createLogger } from '../util/logger';
import { meetingStore } from '../store/meetingStore';
import { recallClient } from '../recall/recallClient';
import { gooseService } from '../goose/liveSession';
import { runPostCallPipeline } from '../integrations/postCall';
import type { BotStatus, TranscriptSegment } from '../types';
import type { DetectedMeeting } from '../calendar/meetingDetector';

const log = createLogger('bot-manager');

/** Create (or fetch) a tracked meeting for a detected calendar meeting. */
export function trackMeeting(detected: DetectedMeeting): string {
  const { event } = detected;
  const existing = event.id ? meetingStore.getByCalendarEventId(event.id) : undefined;
  if (existing) return existing.id;

  const meeting = meetingStore.create({
    calendarEventId: event.id || undefined,
    title: event.title,
    meetingUrl: detected.meetingUrl,
    platform: detected.platform,
    startTime: event.start ?? new Date().toISOString(),
    endTime: event.end,
    attendees: event.attendees,
    organizerEmail: event.organizerEmail,
    isExternal: detected.isExternal,
    recordingEnabled: config.scheduling.defaultRecordingEnabled,
  });
  gooseService.ensure(meeting.id, meeting.title);
  log.info(`tracking meeting "${meeting.title}" (${meeting.platform}, external=${meeting.isExternal})`);
  return meeting.id;
}

/** Dispatch a Recall bot to join the meeting. */
export async function dispatchBot(meetingId: string): Promise<void> {
  const meeting = meetingStore.get(meetingId);
  if (!meeting) return;
  if (meeting.botId) return; // already dispatched

  if (!recallClient.enabled) {
    log.warn(`Recall not configured; cannot dispatch bot for ${meetingId}`);
    return;
  }

  meetingStore.update(meetingId, { status: 'joining' });
  const bot = await recallClient.createBot({
    meetingUrl: meeting.meetingUrl,
    botName: config.recall.botDisplayName,
    realtimeWebhookUrl: `${config.publicBaseUrl}/webhooks/recall`,
    recordMedia: meeting.recordingEnabled,
    metadata: { meetingId },
  });
  meetingStore.update(meetingId, { botId: bot.id });
  log.info(`dispatched bot ${bot.id} for meeting ${meetingId}`);
}

/**
 * Turn stored recording on/off. When turning off, the bot stays in the call and
 * Goose keeps answering from its live context — only durable media + persisted
 * transcript stop. This is the "keep Goose, drop the recording" control.
 */
export async function setRecording(meetingId: string, enabled: boolean): Promise<void> {
  const meeting = meetingStore.get(meetingId);
  if (!meeting) throw new Error('meeting not found');

  if (meeting.botId && recallClient.enabled) {
    if (enabled) await recallClient.startMediaRecording(meeting.botId);
    else await recallClient.stopMediaRecording(meeting.botId);
  }

  const inCall = meeting.status === 'in_call' || meeting.status === 'recording' || meeting.status === 'live_only';
  const nextStatus: BotStatus = inCall ? (enabled ? 'recording' : 'live_only') : meeting.status;
  meetingStore.update(meetingId, { recordingEnabled: enabled, status: nextStatus });
  log.info(`recording ${enabled ? 'ENABLED' : 'DISABLED'} for ${meetingId}; bot stays in call`);
}

/** Force the bot to leave a call. */
export async function leaveCall(meetingId: string): Promise<void> {
  const meeting = meetingStore.get(meetingId);
  if (!meeting?.botId) return;
  if (recallClient.enabled) await recallClient.leaveCall(meeting.botId);
  meetingStore.update(meetingId, { status: 'done' });
}

const STATUS_MAP: Record<string, BotStatus> = {
  joining_call: 'joining',
  in_waiting_room: 'joining',
  in_call_not_recording: 'in_call',
  recording_permission_allowed: 'recording',
  in_call_recording: 'recording',
  call_ended: 'done',
  done: 'done',
  fatal: 'error',
};

/** Handle a Recall bot.status_change event. */
export async function handleBotStatus(botId: string, code: string): Promise<void> {
  const meeting = meetingStore.getByBotId(botId);
  if (!meeting) return;

  let status = STATUS_MAP[code] ?? meeting.status;
  // Respect the recording toggle: a bot "in call" with recording off is live-only.
  if (status === 'recording' && !meeting.recordingEnabled) status = 'live_only';
  if (status === 'in_call' && !meeting.recordingEnabled) status = 'live_only';

  meetingStore.update(meeting.id, { status });
  log.info(`bot ${botId} status=${code} -> ${status}`);

  if (status === 'done') {
    gooseService.end(meeting.id);
    void runPostCallPipeline(meeting.id).catch((err) => log.error('post-call pipeline failed', err));
  }
}

/** Handle a Recall real-time transcript segment. */
export function handleTranscript(botId: string, segment: TranscriptSegment): void {
  const meeting = meetingStore.getByBotId(botId);
  if (!meeting) return;
  meetingStore.appendTranscript(meeting.id, segment); // persists only if recording on
  gooseService.ensure(meeting.id, meeting.title).ingest(segment); // always feeds Goose
}
