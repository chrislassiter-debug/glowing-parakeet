import { config } from '../config/env';
import { createLogger } from '../util/logger';
import { meetingStore } from '../store/meetingStore';
import { recallClient } from '../recall/recallClient';
import { summarizeMeeting, transcriptToText } from '../notetaker/summarizer';
import { extractInsights } from './insights';
import { draftFollowupEmails } from './followupEmails';
import { createGmailDrafts } from './gmailDrafts';
import { exportRecording } from './storage';
import { syncToCrm } from './crm';
import { coachDeal } from './dealCoach';

const log = createLogger('post-call');

/**
 * Runs after a call ends: export the recording to file storage, generate notes,
 * scrub insights, draft follow-up emails, and attach everything to the CRM.
 * Each step is independent and best-effort so one failure never blocks the rest.
 */
export async function runPostCallPipeline(meetingId: string): Promise<void> {
  const meeting = meetingStore.get(meetingId);
  if (!meeting) return;
  log.info(`starting post-call pipeline for ${meetingId} ("${meeting.title}")`);

  // 1. Recording export — only if the call was actually recorded.
  if (meeting.recordingEnabled && meeting.botId && recallClient.enabled) {
    try {
      const url = await recallClient.getRecordingDownloadUrl(meeting.botId);
      if (url) {
        meetingStore.update(meetingId, { recordingUrl: url });
        const exports = await exportRecording(meetingStore.get(meetingId)!, url);
        meetingStore.update(meetingId, { recordingExports: exports });
      } else {
        log.info(`no recording available for ${meetingId} yet`);
      }
    } catch (err) {
      log.error('recording export failed', err);
    }
  } else if (!meeting.recordingEnabled) {
    log.info(`${meetingId} ran live-only; no recording to export`);
  }

  // Nothing else to do without a stored transcript (live-only meetings).
  const current = meetingStore.get(meetingId)!;
  if (current.transcript.length === 0) {
    log.info(`no stored transcript for ${meetingId}; skipping notes/insights/emails/CRM`);
    return;
  }
  const transcript = transcriptToText(current);

  // 2. AI notetaker.
  try {
    await summarizeMeeting(meetingId);
  } catch (err) {
    log.error('note generation failed', err);
  }

  // 3. Insight scrubbing.
  if (config.insights.enabled && config.features.goose) {
    try {
      const insights = await extractInsights(transcript, current.title);
      meetingStore.update(meetingId, { insights });
    } catch (err) {
      log.error('insight extraction failed', err);
    }
  }

  // 4. Follow-up emails (group + per-persona).
  if (config.features.goose) {
    try {
      const m = meetingStore.get(meetingId)!;
      let followupEmails = await draftFollowupEmails({
        transcript,
        meetingTitle: m.title,
        attendees: m.attendees,
        notes: m.notes,
        insights: m.insights,
      });
      // Optionally land them as Gmail drafts for human review (never auto-sent).
      followupEmails = await createGmailDrafts(followupEmails, m.attendees);
      meetingStore.update(meetingId, { followupEmails });
    } catch (err) {
      log.error('follow-up email drafting failed', err);
    }
  }

  // 5. Deal coaching: discovery gaps + layered follow-up questions.
  if (config.features.goose) {
    try {
      const m = meetingStore.get(meetingId)!;
      const coaching = await coachDeal({
        transcript,
        meetingTitle: m.title,
        notes: m.notes,
        insights: m.insights,
      });
      meetingStore.update(meetingId, { coaching });
    } catch (err) {
      log.error('deal coaching failed', err);
    }
  }

  // 6. CRM attachment.
  if (config.crm.provider !== 'none') {
    try {
      const crmSync = await syncToCrm(meetingStore.get(meetingId)!);
      if (crmSync) meetingStore.update(meetingId, { crmSync });
    } catch (err) {
      log.error('CRM sync failed', err);
    }
  }

  log.info(`post-call pipeline complete for ${meetingId}`);
}
