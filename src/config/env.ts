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

  database: {
    // Postgres connection string. When set, meetings/transcripts are persisted
    // and reloaded on startup; when empty, the store is in-memory (demo mode).
    url: str('DATABASE_URL'),
  },

  recall: {
    apiKey: recallApiKey,
    region: str('RECALL_REGION', 'us-west-2'),
    // Svix signing secret (whsec_...) from the Recall dashboard. When set,
    // webhook requests must carry a valid Svix signature.
    webhookSecret: str('RECALL_WEBHOOK_SECRET'),
    // LOCAL DEV ONLY: plain shared-secret header fallback for curl-driven
    // testing when no Svix secret is configured. Never set in production.
    webhookDevSecret: str('RECALL_WEBHOOK_DEV_SECRET'),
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
    // Where finished recordings get exported. Any of: local, gdrive, s3,
    // dropbox, sharepoint.
    destinations: list('RECORDING_DESTINATIONS'),
    localDir: str('RECORDING_LOCAL_DIR', './recordings'),
    driveFolderId: str('GOOGLE_DRIVE_FOLDER_ID'),
    s3: {
      bucket: str('S3_BUCKET'),
      region: str('S3_REGION', str('AWS_REGION', 'us-east-1')),
      prefix: str('S3_PREFIX', 'recordings/'),
    },
    dropbox: {
      accessToken: str('DROPBOX_ACCESS_TOKEN'),
      folder: str('DROPBOX_FOLDER', '/recordings'),
    },
    sharepoint: {
      tenantId: str('MS_TENANT_ID'),
      clientId: str('MS_CLIENT_ID'),
      clientSecret: str('MS_CLIENT_SECRET'),
      driveId: str('MS_DRIVE_ID'),
      folder: str('MS_UPLOAD_FOLDER', 'Recordings'),
    },
  },

  crm: {
    // none | webhook | hubspot | salesforce
    provider: str('CRM_PROVIDER', 'none').toLowerCase(),
    webhookUrl: str('CRM_WEBHOOK_URL'),
    apiToken: str('CRM_API_TOKEN'),
    salesforce: {
      instanceUrl: str('SALESFORCE_INSTANCE_URL'),
      accessToken: str('SALESFORCE_ACCESS_TOKEN'),
      apiVersion: str('SALESFORCE_API_VERSION', 'v60.0'),
      // Optional record to relate the logged activity to (Account/Opportunity Id).
      defaultWhatId: str('SALESFORCE_DEFAULT_WHAT_ID'),
    },
    hubspot: {
      accessToken: str('HUBSPOT_ACCESS_TOKEN'),
    },
  },

  followup: {
    // Create Gmail drafts (in the synced account) for the generated emails so a
    // human can review and send them. Requires the Google OAuth refresh token to
    // include the gmail.compose scope.
    gmailDrafts: bool('FOLLOWUP_GMAIL_DRAFTS', false),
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
