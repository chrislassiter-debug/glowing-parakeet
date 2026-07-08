import type { Server } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { createLogger } from '../util/logger';
import { meetingStore } from '../store/meetingStore';
import { gooseService } from '../goose/liveSession';
import type { TranscriptSegment, TrackedMeeting } from '../types';

const log = createLogger('ws');

type ClientMessage = { type: 'ask'; question: string } | { type: 'suggest' };

const rooms = new Map<string, Set<WebSocket>>();

function join(meetingId: string, ws: WebSocket): void {
  let room = rooms.get(meetingId);
  if (!room) {
    room = new Set();
    rooms.set(meetingId, room);
  }
  room.add(ws);
}

function leave(meetingId: string, ws: WebSocket): void {
  const room = rooms.get(meetingId);
  if (!room) return;
  room.delete(ws);
  if (room.size === 0) rooms.delete(meetingId);
}

function broadcast(meetingId: string, payload: unknown): void {
  const room = rooms.get(meetingId);
  if (!room) return;
  const data = JSON.stringify(payload);
  for (const ws of room) {
    if (ws.readyState === WebSocket.OPEN) ws.send(data);
  }
}

function send(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

/** Attach the Goose live-chat WebSocket server at /ws?meetingId=<id>. */
export function attachWebSocketServer(server: Server): void {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url ?? '', 'http://localhost');
    const meetingId = url.searchParams.get('meetingId') ?? '';
    const meeting = meetingStore.get(meetingId);

    if (!meeting) {
      send(ws, { type: 'error', message: 'unknown meetingId' });
      ws.close();
      return;
    }

    join(meetingId, ws);
    log.info(`client joined live chat for ${meetingId}`);
    send(ws, { type: 'connected', meeting: summarize(meeting) });

    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        send(ws, { type: 'error', message: 'invalid JSON' });
        return;
      }
      if (msg.type === 'ask' && typeof msg.question === 'string') {
        void answer(ws, meetingId, msg.question);
      } else if (msg.type === 'suggest') {
        void suggest(ws, meetingId);
      }
    });

    ws.on('close', () => leave(meetingId, ws));
  });

  // Fan out live transcript + status changes to connected clients.
  meetingStore.on('transcript:segment', (meetingId: string, segment: TranscriptSegment) => {
    broadcast(meetingId, { type: 'transcript', segment });
  });
  meetingStore.on('meeting:updated', (meeting: TrackedMeeting) => {
    broadcast(meeting.id, { type: 'status', status: meeting.status, recordingEnabled: meeting.recordingEnabled });
  });

  log.info('Goose live-chat WebSocket server ready at /ws');
}

async function answer(ws: WebSocket, meetingId: string, question: string): Promise<void> {
  const meeting = meetingStore.get(meetingId);
  if (!meeting) return;
  const session = gooseService.ensure(meetingId, meeting.title);
  await streamToClient(ws, session.ask(question));
}

/** Stream spicy tier-2/3 question suggestions for the live call. */
async function suggest(ws: WebSocket, meetingId: string): Promise<void> {
  const meeting = meetingStore.get(meetingId);
  if (!meeting) return;
  const session = gooseService.ensure(meetingId, meeting.title);
  await streamToClient(ws, session.suggest());
}

async function streamToClient(ws: WebSocket, stream: AsyncGenerator<string>): Promise<void> {
  send(ws, { type: 'goose:start' });
  try {
    for await (const delta of stream) {
      send(ws, { type: 'goose:delta', text: delta });
    }
    send(ws, { type: 'goose:done' });
  } catch (err) {
    log.error('Goose stream failed', err);
    send(ws, { type: 'error', message: 'Goose is unavailable (check ANTHROPIC_API_KEY)' });
  }
}

function summarize(meeting: TrackedMeeting) {
  return {
    id: meeting.id,
    title: meeting.title,
    status: meeting.status,
    recordingEnabled: meeting.recordingEnabled,
  };
}
