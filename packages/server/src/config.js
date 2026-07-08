// Loads runtime configuration from the environment (populated by the install
// wizard into .env at the repo root) with safe defaults.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../../..');

// Load .env from the repo root if present.
dotenv.config({ path: path.join(REPO_ROOT, '.env') });

export const config = {
  apiKey: process.env.ANTHROPIC_API_KEY || '',
  model: process.env.AIUTO_MODEL || 'claude-opus-4-8',
  personaFile: process.env.AIUTO_PERSONA_FILE || 'personas/aiuto.voice.md',
  port: Number(process.env.AIUTO_PORT || 8787),
  host: process.env.AIUTO_HOST || '0.0.0.0',
  installName: process.env.AIUTO_INSTALL_NAME || 'Aiuto.live',
  dataScope: process.env.AIUTO_DATA_SCOPE || 'conversation',
  // Folder the customer drops files/notes into for the assistant to use as
  // actionable reference during a call.
  knowledgeDir: process.env.AIUTO_KNOWLEDGE_DIR || 'knowledge',
};

export function knowledgePath() {
  return path.isAbsolute(config.knowledgeDir)
    ? config.knowledgeDir
    : path.join(REPO_ROOT, config.knowledgeDir);
}

export function isConfigured() {
  return Boolean(config.apiKey);
}

export function personaPath() {
  return path.isAbsolute(config.personaFile)
    ? config.personaFile
    : path.join(REPO_ROOT, config.personaFile);
}

export function assertPersonaExists() {
  const p = personaPath();
  if (!fs.existsSync(p)) {
    throw new Error(`Persona file not found: ${p}`);
  }
  return p;
}
