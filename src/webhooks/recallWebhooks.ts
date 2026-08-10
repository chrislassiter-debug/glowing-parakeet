import express, { Router, type Request, type Response } from 'express';
import { config } from '../config/env';
import { createLogger } from '../util/logger';
import { handleBotStatus, handleTranscript } from '../bot/botManager';
import { verifySvixSignature } from './svix';
import type { RecallStatusEvent, RecallTranscriptEvent } from '../recall/types';
import type { TranscriptSegment } from '../types';

const log = createLogger('recall-webhook');

/**
 * Webhook auth, in order of preference:
 *  1. RECALL_WEBHOOK_SECRET (whsec_...) — Svix signature verification over the
 *     raw body. This is the production path; Recall signs its webhooks with
 *     Svix. When set, unsigned/invalid requests are rejected.
 *  2. RECALL_WEBHOOK_DEV_SECRET — LOCAL DEV ONLY: plain shared-secret header
 *     (`x-webhook-secret`) for driving the endpoint by hand with curl. Never
 *     set this in production; it offers no replay protection and the secret
 *     transits every request.
 *  3. Neither set — requests are accepted unauthenticated (demo mode, where no
 *     real Recall traffic exists). A warning is logged at startup.
 */
function authenticate(req: Request, rawBody: Buffer): { ok: true } | { ok: false; error: string } {
  if (config.recall.webhookSecret) {
    const verdict = verifySvixSignature({
      secret: config.recall.webhookSecret,
      payload: rawBody,
      headers: {
        id: req.header('svix-id'),
        timestamp: req.header('svix-timestamp'),
        signature: req.header('svix-signature'),
      },
    });
    if (!verdict.valid) return { ok: false, error: `svix verification failed: ${verdict.reason}` };
    return { ok: true };
  }

  if (config.recall.webhookDevSecret) {
    // LOCAL DEV ONLY — see the block comment above.
    if (req.header('x-webhook-secret') !== config.recall.webhookDevSecret) {
      return { ok: false, error: 'invalid dev webhook secret' };
    }
    return { ok: true };
  }

  return { ok: true }; // demo mode: unauthenticated
}

export function recallWebhookRouter(): Router {
  const router = Router();

  if (!config.recall.webhookSecret) {
    if (config.recall.webhookDevSecret) {
      log.warn('webhooks using RECALL_WEBHOOK_DEV_SECRET (plain shared secret) — LOCAL DEV ONLY');
    } else {
      log.warn('RECALL_WEBHOOK_SECRET not set — webhooks are UNAUTHENTICATED (demo mode only)');
    }
  }

  // Svix signatures are computed over the raw bytes, so this route must see
  // the unparsed body — it is mounted before the app-wide express.json().
  router.post('/recall', express.raw({ type: '*/*', limit: '2mb' }), (req: Request, res: Response) => {
    const rawBody: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');

    const auth = authenticate(req, rawBody);
    if (!auth.ok) {
      log.warn(`rejected webhook: ${auth.error}`);
      return res.status(401).json({ error: auth.error });
    }

    let body: { event?: string };
    try {
      body = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'invalid JSON' });
    }
    const event = body?.event ?? '';

    try {
      if (event.startsWith('transcript.')) {
        handleTranscriptEvent(body as unknown as RecallTranscriptEvent);
      } else if (event === 'bot.status_change') {
        handleStatusEvent(body as unknown as RecallStatusEvent);
      } else {
        log.debug(`ignoring event ${event}`);
      }
    } catch (err) {
      log.error('error handling webhook', err);
    }

    // Always 200 quickly so Recall does not retry on our processing errors.
    return res.status(200).json({ ok: true });
  });

  return router;
}

function handleTranscriptEvent(evt: RecallTranscriptEvent): void {
  const botId = evt.data?.bot?.id;
  const words = evt.data?.data?.words ?? [];
  if (!botId || words.length === 0) return;

  const text = words.map((w) => w.text).join(' ').replace(/\s+([.,!?])/g, '$1').trim();
  if (!text) return;

  const startSec = words[0]?.start_timestamp?.relative ?? 0;
  const endSec = words[words.length - 1]?.end_timestamp?.relative ?? startSec;

  const segment: TranscriptSegment = {
    speaker: evt.data?.data?.participant?.name || 'Unknown speaker',
    text,
    startMs: Math.round(startSec * 1000),
    endMs: Math.round(endSec * 1000),
    isFinal: evt.event === 'transcript.data',
    receivedAt: new Date().toISOString(),
  };
  handleTranscript(botId, segment);
}

function handleStatusEvent(evt: RecallStatusEvent): void {
  const botId = evt.data?.bot?.id;
  const code = evt.data?.status?.code ?? evt.data?.data?.status?.code;
  if (!botId || !code) return;
  void handleBotStatus(botId, code);
}
