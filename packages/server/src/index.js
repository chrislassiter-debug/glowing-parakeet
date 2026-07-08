// Aiuto.live backend. Serves the web client, exposes the chat API backed by
// Claude, and handles mobile device pairing. Desktop, web, and mobile clients
// all connect here.
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import express from 'express';

import { config, isConfigured, REPO_ROOT } from './config.js';
import { streamChat } from './claude.js';
import { personaTitle } from './persona.js';
import { knowledgeStatus } from './knowledge.js';
import { createPairingCode, redeemPairingCode, isValidToken } from './pairing.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.join(REPO_ROOT, 'packages', 'web');

const app = express();
app.use(express.json({ limit: '1mb' }));

// --- helpers ---------------------------------------------------------------

function isLoopback(req) {
  const ip = req.ip || req.socket.remoteAddress || '';
  return ip.includes('127.0.0.1') || ip.includes('::1') || ip === '::ffff:127.0.0.1';
}

// A request may talk to the chat API if it's local (same machine) or presents a
// valid pairing token (a paired phone on the LAN).
function isAuthorized(req) {
  const auth = req.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (token) return isValidToken(token);
  return isLoopback(req);
}

function lanAddress() {
  for (const iface of Object.values(os.networkInterfaces())) {
    for (const net of iface || []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return '127.0.0.1';
}

// --- routes ----------------------------------------------------------------

app.get('/health', (_req, res) => {
  res.json({ ok: true, configured: isConfigured(), name: config.installName });
});

app.get('/api/config', (_req, res) => {
  res.json({
    name: config.installName,
    persona: personaTitle(),
    model: config.model,
    dataScope: config.dataScope,
    configured: isConfigured(),
    knowledge: knowledgeStatus(),
  });
});

// Desktop/web asks for a pairing code to show the user.
app.post('/api/pair/new', (req, res) => {
  if (!isLoopback(req)) return res.status(403).json({ error: 'pairing must be initiated locally' });
  const { code, expiresInMs } = createPairingCode();
  res.json({ code, expiresInMs, lanUrl: `http://${lanAddress()}:${config.port}` });
});

// Mobile app redeems the code for a token.
app.post('/api/pair/redeem', (req, res) => {
  const { code } = req.body || {};
  const token = redeemPairingCode(String(code || '').trim());
  if (!token) return res.status(401).json({ error: 'invalid or expired code' });
  res.json({ token, name: config.installName });
});

// Streaming chat over Server-Sent Events. Body: { messages: [...] }.
app.post('/api/chat', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({ error: 'unauthorized — pair this device first' });
  }
  if (!isConfigured()) {
    return res.status(503).json({ error: 'assistant not configured — run the install wizard' });
  }

  const messages = Array.isArray(req.body?.messages) ? req.body.messages : null;
  if (!messages || messages.length === 0) {
    return res.status(400).json({ error: 'messages required' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  try {
    await streamChat({
      messages,
      signal: controller.signal,
      onText: (delta) => send('delta', { text: delta }),
    });
    send('done', {});
  } catch (err) {
    if (!controller.signal.aborted) {
      send('error', { message: err?.message || 'chat failed' });
    }
  } finally {
    res.end();
  }
});

// Non-streaming chat for clients that can't consume SSE (e.g. the mobile app).
// Body: { messages: [...] } -> { reply }.
app.post('/api/chat/complete', async (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({ error: 'unauthorized — pair this device first' });
  }
  if (!isConfigured()) {
    return res.status(503).json({ error: 'assistant not configured — run the install wizard' });
  }
  const messages = Array.isArray(req.body?.messages) ? req.body.messages : null;
  if (!messages || messages.length === 0) {
    return res.status(400).json({ error: 'messages required' });
  }
  try {
    const reply = await streamChat({ messages });
    res.json({ reply });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'chat failed' });
  }
});

// Static web client (served last so API routes win).
app.use(express.static(WEB_DIR));

app.listen(config.port, config.host, () => {
  const local = `http://127.0.0.1:${config.port}`;
  const lan = `http://${lanAddress()}:${config.port}`;
  console.log(`\n  ${config.installName} is running.`);
  console.log(`  Web / desktop : ${local}`);
  console.log(`  Phone (LAN)   : ${lan}`);
  if (!isConfigured()) {
    console.log('\n  ⚠  No API key configured. Run: npm run install:wizard\n');
  } else {
    console.log(`  Model         : ${config.model}\n`);
  }
});
