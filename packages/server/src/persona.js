// Loads the assistant "voice" from the persona file and hands it to Claude as
// the system prompt. The file is read fresh (and cached by mtime) so editing
// personas/aiuto.voice.md takes effect without a restart.
import fs from 'node:fs';
import { assertPersonaExists } from './config.js';

let cache = { path: null, mtimeMs: 0, text: '' };

function stripFrontMatterComment(raw) {
  // Remove a leading HTML comment block (the authoring notes) if present.
  return raw.replace(/^\s*<!--[\s\S]*?-->\s*/, '').trim();
}

export function loadPersona() {
  const p = assertPersonaExists();
  const stat = fs.statSync(p);
  if (cache.path === p && cache.mtimeMs === stat.mtimeMs) {
    return cache.text;
  }
  const raw = fs.readFileSync(p, 'utf8');
  const text = stripFrontMatterComment(raw);
  cache = { path: p, mtimeMs: stat.mtimeMs, text };
  return text;
}

// A short human-readable name pulled from the first markdown heading, for UIs.
export function personaTitle() {
  const text = loadPersona();
  const m = text.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : 'Aiuto.live Assistant';
}
