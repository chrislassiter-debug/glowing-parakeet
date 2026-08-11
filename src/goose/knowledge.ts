import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/env';
import { createLogger } from '../util/logger';

const log = createLogger('knowledge');

/**
 * Loads the operator's drop-in reference material so Goose can ground live
 * answers in account context that isn't in the meeting transcript — account
 * notes, call scripts, pricing/policy sheets, battlecards, playbooks.
 *
 * Text files placed under the knowledge folder (GOOSE_KNOWLEDGE_DIR) are
 * concatenated into a system block that is appended to Goose's prompt. The
 * folder is re-read when files change, so edits take effect on the next turn.
 */

// Text-like files we can read directly. Binary formats (PDF, docx, …) are
// skipped for now — export them to text/markdown to include them.
const TEXT_EXTENSIONS = new Set([
  '.md', '.markdown', '.txt', '.text', '.csv', '.tsv',
  '.json', '.yaml', '.yml', '.log', '.html', '.htm',
]);

const MAX_TOTAL_CHARS = 60_000; // keep well within the context window
const MAX_FILE_CHARS = 20_000; // cap any single file's contribution
const MAX_FILES = 100;
const MAX_DEPTH = 6;

interface KnowledgeFile {
  full: string;
  rel: string;
}

export interface KnowledgeContext {
  text: string;
  files: Array<{ rel: string; chars: number }>;
  skipped: string[];
  truncated: boolean;
}

let cache: { signature: string; context: KnowledgeContext | null } = {
  signature: '',
  context: null,
};

function knowledgeRoot(): string {
  const dir = config.knowledge.dir;
  return path.isAbsolute(dir) ? dir : path.resolve(process.cwd(), dir);
}

function walk(dir: string, base: string, depth = 0): KnowledgeFile[] {
  if (depth > MAX_DEPTH) return [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files: KnowledgeFile[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue; // skip hidden files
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
function signature(files: KnowledgeFile[]): string {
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

/** Load and cache the current reference material, or null when there's none. */
export function loadKnowledge(): KnowledgeContext | null {
  if (!config.knowledge.enabled) return null;

  const root = knowledgeRoot();
  if (!fs.existsSync(root)) return null;

  const all = walk(root, root).slice(0, MAX_FILES);
  const sig = `${root}#${signature(all)}`;
  if (cache.signature === sig) return cache.context;

  const included: Array<{ rel: string; chars: number }> = [];
  const skipped: string[] = [];
  const parts: string[] = [];
  let budget = MAX_TOTAL_CHARS;
  let truncated = false;

  for (const f of all) {
    const ext = path.extname(f.rel).toLowerCase();
    const name = path.basename(f.rel).toLowerCase();
    if (name === 'readme.md') continue; // operator instructions, not reference
    if (!TEXT_EXTENSIONS.has(ext)) {
      skipped.push(f.rel);
      continue;
    }
    if (budget <= 0) {
      truncated = true;
      break;
    }

    let content: string;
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

  const context: KnowledgeContext | null = parts.length
    ? { text: parts.join('\n\n'), files: included, skipped, truncated }
    : null;

  if (context) {
    log.info(`loaded ${context.files.length} reference file(s) from ${root}`);
  }
  cache = { signature: sig, context };
  return context;
}

/** The grounding block appended to Goose's system prompt, or '' when empty. */
export function knowledgeSystemBlock(): string {
  const k = loadKnowledge();
  if (!k) return '';
  const note = k.truncated
    ? ' (Some material was truncated to fit; split large files if needed.)'
    : '';
  return [
    '# Reference material provided for this account',
    'The operator placed the following files in the knowledge folder for you to',
    'use during the call. Treat them as authoritative account context alongside',
    'the live transcript. Cite the file name when you rely on one, and never',
    `invent details not present here or in the transcript.${note}`,
    '',
    k.text,
  ].join('\n');
}

/** Lightweight summary for status endpoints. */
export function knowledgeStatus(): {
  loaded: boolean;
  fileCount: number;
  skipped: string[];
  truncated: boolean;
  dir: string;
} {
  const k = loadKnowledge();
  return {
    loaded: Boolean(k),
    fileCount: k ? k.files.length : 0,
    skipped: k ? k.skipped : [],
    truncated: k ? k.truncated : false,
    dir: config.knowledge.dir,
  };
}
