#!/usr/bin/env node
// Aiuto.live desktop launcher. Starts the backend and opens the app UI in the
// user's browser. This is the "desktop version" — a local app window backed by
// the same server the web and mobile clients use.
//
// (For a fully native window, wrap this with Electron or Tauri later; the
//  server + web UI are already the app, so that's purely packaging.)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

// Read the configured port from .env without pulling in dotenv.
function readPort() {
  try {
    const env = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
    const m = env.match(/^AIUTO_PORT=(.+)$/m);
    return m ? m[1].trim() : '8787';
  } catch {
    return '8787';
  }
}

function openBrowser(url) {
  const platform = process.platform;
  const cmd = platform === 'darwin' ? 'open'
    : platform === 'win32' ? 'cmd'
    : 'xdg-open';
  const args = platform === 'win32' ? ['/c', 'start', '', url] : [url];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
}

const port = readPort();
const url = `http://127.0.0.1:${port}`;

if (!fs.existsSync(path.join(ROOT, '.env'))) {
  console.log('\n  Aiuto.live is not configured yet.');
  console.log('  Run the installer first:  npm run install:wizard\n');
  process.exit(1);
}

console.log(`\n  Launching Aiuto.live desktop…  (${url})`);

const server = spawn(process.execPath, [path.join(ROOT, 'packages/server/src/index.js')], {
  cwd: ROOT,
  stdio: 'inherit',
});

// Give the server a moment to bind, then open the window.
setTimeout(() => openBrowser(url), 1200);

const shutdown = () => { server.kill(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
server.on('exit', (code) => process.exit(code ?? 0));
