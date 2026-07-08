// A tiny stdin line reader used by the install wizard.
// - On a real terminal it reads character-by-character and can mask secrets.
// - On piped/automated input it reads whole lines.
// One data listener owns stdin, so there is no readline conflict.
import process from 'node:process';

const stdin = process.stdin;
const isTTY = Boolean(stdin.isTTY);

let buffer = '';
const waiters = []; // { resolve, mask }
const ready = [];   // lines received before a waiter asked for them
let started = false;
let ended = false;

function emitLine(line) {
  const w = waiters.shift();
  if (w) w.resolve(line);
  else ready.push(line);
}

function start() {
  if (started) return;
  started = true;
  stdin.setEncoding('utf8');
  if (isTTY && stdin.setRawMode) stdin.setRawMode(true);
  stdin.resume();

  stdin.on('data', (data) => {
    if (isTTY) {
      for (const ch of data) {
        const code = ch.charCodeAt(0);
        if (code === 3) { process.stdout.write('\n'); process.exit(1); } // Ctrl-C
        if (ch === '\r' || ch === '\n') {
          process.stdout.write('\n');
          const line = buffer; buffer = '';
          emitLine(line);
        } else if (code === 127 || code === 8) { // backspace
          if (buffer.length) { buffer = buffer.slice(0, -1); process.stdout.write('\b \b'); }
        } else {
          buffer += ch;
          const w = waiters[0];
          process.stdout.write(w && w.mask ? '*' : ch);
        }
      }
    } else {
      buffer += data;
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        emitLine(line);
      }
    }
  });

  stdin.on('end', () => {
    ended = true;
    if (buffer.length) { emitLine(buffer.replace(/\r$/, '')); buffer = ''; }
    while (waiters.length) waiters.shift().resolve('');
  });
}

// Ask a question and resolve with the trimmed answer (or `def` if empty).
export function prompt(question, { mask = false, def = '' } = {}) {
  start();
  process.stdout.write(question + ' ');
  return new Promise((resolve) => {
    const done = (line) => resolve(((line ?? '').trim()) || def);
    if (ready.length) done(ready.shift());
    else if (ended) done('');
    else waiters.push({ resolve: done, mask });
  });
}

export function closeInput() {
  if (isTTY && stdin.setRawMode) stdin.setRawMode(false);
  stdin.pause();
}
