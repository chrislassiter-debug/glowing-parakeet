// Aiuto.live web client. Talks to the same-origin backend. Streams replies over
// SSE and can show a pairing code so a phone can join.
const $ = (sel) => document.querySelector(sel);
const log = $('#log');
const input = $('#input');
const composer = $('#composer');
const sendBtn = $('#send');

const messages = []; // running conversation sent to the API

function addBubble(role, text = '') {
  const el = document.createElement('div');
  el.className = `msg ${role}`;
  el.textContent = text;
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
  return el;
}

async function loadConfig() {
  try {
    const r = await fetch('/api/config');
    const c = await r.json();
    $('#name').textContent = c.name || 'Aiuto.live';
    $('#model').textContent = c.configured ? c.model : 'not configured — run the wizard';
    if (!c.configured) addBubble('system', 'No API key configured yet. Run the install wizard, then reload.');
    if (c.knowledge?.loaded) {
      const n = c.knowledge.fileCount;
      addBubble('system', `${n} reference file${n === 1 ? '' : 's'} loaded from “${c.knowledge.dir}” — I'll use them during the call.`);
    }
  } catch {
    addBubble('system', 'Could not reach the Aiuto.live backend.');
  }
}

async function send(text) {
  addBubble('user', text);
  messages.push({ role: 'user', content: text });
  const bubble = addBubble('assistant', '');
  sendBtn.disabled = true;

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
    });
    if (!res.ok || !res.body) {
      const err = await res.json().catch(() => ({}));
      bubble.textContent = `⚠ ${err.error || res.statusText}`;
      sendBtn.disabled = false;
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let full = '';

    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const events = buf.split('\n\n');
      buf = events.pop() || '';
      for (const chunk of events) {
        const evLine = chunk.split('\n').find((l) => l.startsWith('event: '));
        const dataLine = chunk.split('\n').find((l) => l.startsWith('data: '));
        if (!evLine || !dataLine) continue;
        const ev = evLine.slice(7);
        const data = JSON.parse(dataLine.slice(6));
        if (ev === 'delta') { full += data.text; bubble.textContent = full; log.scrollTop = log.scrollHeight; }
        else if (ev === 'error') { bubble.textContent = `⚠ ${data.message}`; }
      }
    }
    messages.push({ role: 'assistant', content: full });
  } catch (e) {
    bubble.textContent = `⚠ ${e.message}`;
  } finally {
    sendBtn.disabled = false;
  }
}

composer.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  send(text);
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); composer.requestSubmit(); }
});

$('#pairBtn').addEventListener('click', async () => {
  try {
    const r = await fetch('/api/pair/new', { method: 'POST' });
    const d = await r.json();
    if (!r.ok) { alert(d.error || 'pairing failed'); return; }
    $('#pairCode').textContent = d.code;
    $('#lanUrl').textContent = d.lanUrl;
    $('#pairExpiry').textContent = `Code expires in ${Math.round(d.expiresInMs / 60000)} minutes.`;
    $('#pairDialog').showModal();
  } catch {
    alert('Could not create a pairing code.');
  }
});

loadConfig();
