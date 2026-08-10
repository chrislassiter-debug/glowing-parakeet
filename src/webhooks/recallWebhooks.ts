import { Router, type Request, type Response } from 'express';
import { config } from '../config/env';
import { createLogger } from '../util/logger';
import { handleBotStatus, handleTranscript } from '../bot/botManager';
import type { RecallStatusEvent, RecallTranscriptEvent } from '../recall/types';
import type { TranscriptSegment } from '../types';

const log = createLogger('recall-webhook');

export function recallWebhookRouter(): Router {
  const router = Router();

  router.post('/recall', (req: Request, res: Response) => {
    // Optional shared-secret gate. Production should verify Recall's Svix
    // signature headers instead of (or in addition to) this.
    if (config.recall.webhookSecret) {
      const provided = req.header('x-webhook-secret');
      if (provided !== config.recall.webhookSecret) {
        return res.status(401).json({ error: 'invalid webhook secret' });
      }
    }

    const body = req.body as { event?: string };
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
