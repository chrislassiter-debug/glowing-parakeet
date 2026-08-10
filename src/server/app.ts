import path from 'node:path';
import express, { type Express, type Request, type Response } from 'express';
import { config } from '../config/env';
import { createLogger } from '../util/logger';
import { meetingStore } from '../store/meetingStore';
import { googleCalendarClient } from '../calendar/googleCalendar';
import { syncOnce } from '../calendar/calendarSync';
import { setRecording, leaveCall, dispatchBot } from '../bot/botManager';
import { gooseService } from '../goose/liveSession';
import { knowledgeStatus } from '../goose/knowledge';
import { recallWebhookRouter } from '../webhooks/recallWebhooks';
import { runPostCallPipeline } from '../integrations/postCall';
import { seedDemoMeeting } from '../demo/seed';
import type { TranscriptSegment } from '../types';

const log = createLogger('http');

export function createApp(): Express {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true, features: config.features, knowledge: knowledgeStatus() });
  });

  // Reference material Goose has loaded for the current calls (see the
  // knowledge folder / GOOSE_KNOWLEDGE_DIR).
  app.get('/api/knowledge', (_req, res) => {
    res.json(knowledgeStatus());
  });

  // ---- Meetings ----
  app.get('/api/meetings', (_req, res) => {
    res.json(meetingStore.list().map(publicMeeting));
  });

  app.get('/api/meetings/:id', (req, res) => {
    const meeting = meetingStore.get(String(req.params.id));
    if (!meeting) return res.status(404).json({ error: 'not found' });
    return res.json(meeting);
  });

  // Toggle stored recording without removing the bot (Goose stays live).
  app.post('/api/meetings/:id/recording', async (req: Request, res: Response) => {
    const enabled = Boolean(req.body?.enabled);
    try {
      await setRecording(String(req.params.id), enabled);
      const meeting = meetingStore.get(String(req.params.id));
      return res.json({ ok: true, recordingEnabled: meeting?.recordingEnabled, status: meeting?.status });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/meetings/:id/dispatch', async (req, res) => {
    try {
      await dispatchBot(String(req.params.id));
      return res.json({ ok: true, meeting: publicMeeting(meetingStore.get(String(req.params.id))!) });
    } catch (err) {
      return res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/meetings/:id/leave', async (req, res) => {
    await leaveCall(String(req.params.id));
    return res.json({ ok: true });
  });

  // Run the post-call pipeline on demand (notes, insights, coaching, emails,
  // recording export, CRM). Normally triggered automatically when a call ends.
  app.post('/api/meetings/:id/finalize', async (req, res) => {
    const meeting = meetingStore.get(String(req.params.id));
    if (!meeting) return res.status(404).json({ error: 'not found' });
    try {
      await runPostCallPipeline(meeting.id);
      return res.json(meetingStore.get(meeting.id));
    } catch (err) {
      return res.status(500).json({ error: (err as Error).message });
    }
  });

  // ---- Calendar ----
  app.post('/api/calendar/sync', async (_req, res) => {
    try {
      const result = await syncOnce();
      return res.json({ ok: true, ...result });
    } catch (err) {
      return res.status(500).json({ error: (err as Error).message });
    }
  });

  // ---- Google OAuth setup (run once to obtain a refresh token) ----
  app.get('/auth/google', (_req, res) => {
    if (!config.google.clientId) return res.status(400).send('GOOGLE_CLIENT_ID not configured');
    return res.redirect(googleCalendarClient.authUrl());
  });

  app.get('/auth/google/callback', async (req, res) => {
    const code = String(req.query.code ?? '');
    if (!code) return res.status(400).send('missing code');
    try {
      const { refreshToken } = await googleCalendarClient.exchangeCode(code);
      return res.send(
        refreshToken
          ? `Success. Add this to your .env as GOOGLE_REFRESH_TOKEN:\n\n${refreshToken}`
          : 'Authorized, but no refresh token returned (revoke prior access and retry with prompt=consent).',
      );
    } catch (err) {
      return res.status(500).send(`OAuth error: ${(err as Error).message}`);
    }
  });

  // ---- Recall webhooks ----
  app.use('/webhooks', recallWebhookRouter());

  // ---- Demo ----
  // Create a pre-populated demo meeting with a realistic sales discovery
  // transcript so the live chat, recording toggle, and post-call output all
  // work end-to-end without real Recall/calendar traffic.
  app.post('/api/demo/seed', (_req, res) => {
    const meeting = seedDemoMeeting();
    return res.json({ id: meeting.id, title: meeting.title });
  });

  // ---- Local testing helpers (drive Goose without real Recall traffic) ----
  app.post('/api/meetings', (req, res) => {
    const { title, meetingUrl } = req.body ?? {};
    const meeting = meetingStore.create({
      title: title || 'Manual meeting',
      meetingUrl: meetingUrl || 'https://meet.google.com/manual',
      platform: 'unknown',
      startTime: new Date().toISOString(),
      attendees: req.body?.attendees ?? [],
      isExternal: true,
      recordingEnabled: config.scheduling.defaultRecordingEnabled,
      status: 'in_call',
    });
    gooseService.ensure(meeting.id, meeting.title);
    return res.json(publicMeeting(meeting));
  });

  app.post('/api/meetings/:id/simulate-transcript', (req, res) => {
    const meeting = meetingStore.get(String(req.params.id));
    if (!meeting) return res.status(404).json({ error: 'not found' });
    const segment: TranscriptSegment = {
      speaker: req.body?.speaker || 'Speaker',
      text: String(req.body?.text ?? ''),
      startMs: 0,
      endMs: 0,
      isFinal: true,
      receivedAt: new Date().toISOString(),
    };
    meetingStore.appendTranscript(meeting.id, segment);
    gooseService.ensure(meeting.id, meeting.title).ingest(segment);
    return res.json({ ok: true });
  });

  // ---- Static demo UI ----
  app.use(express.static(path.join(__dirname, '..', '..', 'public')));

  app.use((err: Error, _req: Request, res: Response, _next: express.NextFunction) => {
    log.error('unhandled error', err);
    res.status(500).json({ error: 'internal error' });
  });

  return app;
}

function publicMeeting(m: ReturnType<typeof meetingStore.get>) {
  if (!m) return null;
  return {
    id: m.id,
    title: m.title,
    platform: m.platform,
    startTime: m.startTime,
    status: m.status,
    isExternal: m.isExternal,
    recordingEnabled: m.recordingEnabled,
    hasNotes: Boolean(m.notes),
    hasInsights: Boolean(m.insights),
    hasFollowupEmails: Boolean(m.followupEmails),
    hasCoaching: Boolean(m.coaching),
    recordingExports: m.recordingExports ?? [],
    transcriptSegments: m.transcript.length,
  };
}
