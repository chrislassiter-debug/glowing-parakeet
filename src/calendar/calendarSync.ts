import { config } from '../config/env';
import { createLogger } from '../util/logger';
import { googleCalendarClient } from './googleCalendar';
import { detectMeeting } from './meetingDetector';
import { meetingStore } from '../store/meetingStore';
import { trackMeeting, dispatchBot } from '../bot/botManager';

const log = createLogger('calendar-sync');

/**
 * One sync pass: find upcoming external meetings on the calendar, start tracking
 * them, and dispatch a bot once a meeting is within the join lead window.
 */
export async function syncOnce(): Promise<{ tracked: number; dispatched: number }> {
  if (!googleCalendarClient.enabled) {
    log.warn('calendar sync skipped (Google Calendar not configured)');
    return { tracked: 0, dispatched: 0 };
  }

  const events = await googleCalendarClient.listUpcomingEvents(config.scheduling.lookaheadMinutes);
  let tracked = 0;
  let dispatched = 0;

  for (const event of events) {
    const detected = detectMeeting(event);
    if (!detected || !detected.isExternal) continue; // only auto-join external meetings

    const meetingId = trackMeeting(detected);
    tracked += 1;

    if (shouldDispatchNow(detected.event.start)) {
      const meeting = meetingStore.get(meetingId);
      if (meeting && !meeting.botId) {
        try {
          await dispatchBot(meetingId);
          dispatched += 1;
        } catch (err) {
          log.error(`failed to dispatch bot for ${meetingId}`, err);
          meetingStore.update(meetingId, { status: 'error' });
        }
      }
    }
  }

  log.info(`sync complete: ${tracked} external meeting(s), ${dispatched} bot(s) dispatched`);
  return { tracked, dispatched };
}

function shouldDispatchNow(start?: string): boolean {
  if (!start) return false;
  const startMs = new Date(start).getTime();
  if (Number.isNaN(startMs)) return false;
  const leadMs = config.scheduling.joinLeadMinutes * 60_000;
  const now = Date.now();
  // Within the lead window before start, and not long past start.
  return now >= startMs - leadMs && now <= startMs + 10 * 60_000;
}

let timer: NodeJS.Timeout | null = null;

export function startCalendarSync(): void {
  if (!googleCalendarClient.enabled) {
    log.warn('calendar sync not started (Google Calendar not configured)');
    return;
  }
  const intervalMs = config.scheduling.syncIntervalSeconds * 1000;
  log.info(`starting calendar sync every ${config.scheduling.syncIntervalSeconds}s`);
  void syncOnce().catch((err) => log.error('initial sync failed', err));
  timer = setInterval(() => {
    void syncOnce().catch((err) => log.error('sync failed', err));
  }, intervalMs);
}

export function stopCalendarSync(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
