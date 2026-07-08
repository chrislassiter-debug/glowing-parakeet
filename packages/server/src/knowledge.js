// Loads the customer's drop-in reference material so the assistant can give
// actionable answers during a call. Text files placed under the knowledge
// folder (see AIUTO_KNOWLEDGE_DIR) are concatenated into a grounding block that
// is appended to the system prompt.
import fs from 'node:fs';
import path from 'node:path';
import { config, knowledgePath } from './config.js';

// Text-like files we can read directly. Binary formats (e.g. PDF, docx) are
// skipped for now with a note; convert them to text/markdown to include them.
const TEXT_EXTENSIONS = new Set([
  '.md', '.markdown', '.txt', '.text', '.csv', '.tsv',
  '.json', '.yaml', '.yml', '.log', '.html', '.htm', '.rtf',
]);

const MAX_TOTAL_CHARS = 60_000; // keep well within the context window
const MAX_FILE_CHARS = 20_000;  // cap any single file's contribution
const MAX_FILES = 100;

let cache = { signature: '', context: null };

function walk(dir, base = dir, depth = 0) {
  if (depth > 6) return [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue; // skip hidden files (incl. README stays visible)
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full, base, depth + 1));
    } else if (entry.isFile()) {
      files.push({ full, rel: path.relative(base, full) });
    }
  }
  return files;
}

// A cheap signature of the folder so we only rebuild when files change.
function signature(files) {
  return files
    .map((f) => {
      try {
        const s = fs.statSync(f.full);
        return `${f.rel}:${s.size}:${s.mtimeMs}`;
      } catch {
        return `${f.rel}:missing`;
      }
    })
    .sort()
    .join('|');
}

// Returns { text, files: [{rel, chars}], skipped: [rel], truncated: bool } or
// null when there's nothing to load.
export function loadKnowledge() {
  if (config.dataScope === 'none') return null;

  const root = knowledgePath();
  if (!fs.existsSync(root)) return null;

  const all = walk(root).slice(0, MAX_FILES);
  const sig = `${root}#${signature(all)}`;
  if (cache.signature === sig) return cache.context;

  const included = [];
  const skipped = [];
  let budget = MAX_TOTAL_CHARS;
  let truncated = false;
  const parts = [];

  for (const f of all) {
    const ext = path.extname(f.rel).toLowerCase();
    const name = path.basename(f.rel).toLowerCase();
    // The seed README is operator instructions, not reference material.
    if (name === 'readme.md') continue;
    if (!TEXT_EXTENSIONS.has(ext)) { skipped.push(f.rel); continue; }
    if (budget <= 0) { truncated = true; break; }

    let content;
    try {
      content = fs.readFileSync(f.full, 'utf8');
    } catch {
      skipped.push(f.rel);
      continue;
    }
    if (content.length > MAX_FILE_CHARS) {
      content = content.slice(0, MAX_FILE_CHARS) + '\n…[truncated]…';
      truncated = true;
    }
    if (content.length > budget) {
      content = content.slice(0, budget) + '\n…[truncated]…';
      truncated = true;
    }
    budget -= content.length;
    included.push({ rel: f.rel, chars: content.length });
    parts.push(`### ${f.rel}\n${content.trim()}`);
  }

  const context = parts.length
    ? { text: parts.join('\n\n'), files: included, skipped, truncated }
    : null;

  cache = { signature: sig, context };
  return context;
}

// The grounding block appended to the system prompt.
export function knowledgeSystemBlock() {
  const k = loadKnowledge();
  if (!k) return '';
  const note = k.truncated
    ? ' (Some material was truncated to fit; ask the operator to split large files.)'
    : '';
  return [
    '',
    '# Reference material provided for this call',
    'The operator placed the following files in the knowledge folder for you to',
    'use. Treat them as authoritative context for actionable answers. Cite the',
    `file name when you rely on one. Do not invent details not present here.${note}`,
    '',
    k.text,
  ].join('\n');
}

// Lightweight summary for status endpoints.
export function knowledgeStatus() {
  const k = loadKnowledge();
  return {
    loaded: Boolean(k),
    fileCount: k ? k.files.length : 0,
    skipped: k ? k.skipped : [],
    truncated: k ? k.truncated : false,
    dir: config.knowledgeDir,
  };
}
