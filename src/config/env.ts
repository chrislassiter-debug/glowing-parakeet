import dotenv from 'dotenv';

dotenv.config();

function str(name: string, fallback = ''): string {
  return process.env[name]?.trim() || fallback;
}

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (raw === undefined || raw === '') return fallback;
  return raw === 'true' || raw === '1' || raw === 'yes';
}

function list(name: string): string[] {
  return str(name)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

const recallApiKey = str('RECALL_API_KEY');
const googleRefreshToken = str('GOOGLE_REFRESH_TOKEN');
const googleClientId = str('GOOGLE_CLIENT_ID');
const googleClientSecret = str('GOOGLE_CLIENT_SECRET');
const anthropicApiKey = str('ANTHROPIC_API_KEY');

export const config = {
  port: num('PORT', 3000),
  publicBaseUrl: str('PUBLIC_BASE_URL', 'http://localhost:3000'),

  recall: {
    apiKey: recallApiKey,
    region: str('RECALL_REGION', 'us-west-2'),
    webhookSecret: str('RECALL_WEBHOOK_SECRET'),
    botDisplayName: str('BOT_DISPLAY_NAME', 'Goose Notetaker'),
  },

  google: {
    clientId: googleClientId,
    clientSecret: googleClientSecret,
    redirectUri: str('GOOGLE_REDIRECT_URI', 'http://localhost:3000/auth/google/callback'),
    refreshToken: googleRefreshToken,
    internalDomains: list('INTERNAL_DOMAINS'),
  },

  anthropic: {
    apiKey: anthropicApiKey,
    gooseModel: str('GOOSE_MODEL', 'claude-sonnet-4-6'),
    notesModel: str('NOTES_MODEL', 'claude-opus-4-7'),
  },

  scheduling: {
    syncIntervalSeconds: num('CALENDAR_SYNC_INTERVAL_SECONDS', 300),
    joinLeadMinutes: num('BOT_JOIN_LEAD_MINUTES', 2),
    lookaheadMinutes: num('CALENDAR_LOOKAHEAD_MINUTES', 60),
    defaultRecordingEnabled: bool('DEFAULT_RECORDING_ENABLED', true),
  },

  storage: {
    // Where finished recordings get exported. Any of: local, gdrive.
    destinations: list('RECORDING_DESTINATIONS'),
    localDir: str('RECORDING_LOCAL_DIR', './recordings'),
    driveFolderId: str('GOOGLE_DRIVE_FOLDER_ID'),
  },

  crm: {
    // none | webhook | hubspot | salesforce
    provider: str('CRM_PROVIDER', 'none').toLowerCase(),
    webhookUrl: str('CRM_WEBHOOK_URL'),
    apiToken: str('CRM_API_TOKEN'),
  },

  insights: {
    enabled: bool('INSIGHTS_ENABLED', true),
  },

  features: {
    recall: Boolean(recallApiKey),
    calendar: Boolean(googleClientId && googleClientSecret && googleRefreshToken),
    goose: Boolean(anthropicApiKey),
  },
} as const;

export type AppConfig = typeof config;
