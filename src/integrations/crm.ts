import { config } from '../config/env';
import { createLogger } from '../util/logger';
import type { CrmSyncResult, TrackedMeeting } from '../types';

const log = createLogger('crm');

/** The meeting payload pushed to a CRM (recording link + notes + insights). */
export interface CrmPayload {
  meetingId: string;
  title: string;
  startTime: string;
  attendees: { email: string; name?: string }[];
  recordingExports: { destination: string; location: string }[];
  recordingUrl?: string;
  summary?: string;
  actionItems?: string[];
  insights?: TrackedMeeting['insights'];
}

export interface CrmConnector {
  readonly provider: string;
  sync(payload: CrmPayload): Promise<CrmSyncResult>;
}

function payloadFor(meeting: TrackedMeeting): CrmPayload {
  return {
    meetingId: meeting.id,
    title: meeting.title,
    startTime: meeting.startTime,
    attendees: meeting.attendees.map((a) => ({ email: a.email, name: a.displayName })),
    recordingExports: meeting.recordingExports ?? [],
    recordingUrl: meeting.recordingUrl,
    summary: meeting.notes?.summary,
    actionItems: meeting.notes?.actionItems,
    insights: meeting.insights,
  };
}

/**
 * Generic connector that POSTs the meeting payload to a configured endpoint.
 * Works with any CRM fronted by a webhook/automation (Zapier, Make, custom),
 * and serves as the template for first-class HubSpot/Salesforce connectors.
 */
class WebhookCrmConnector implements CrmConnector {
  readonly provider = 'webhook';

  async sync(payload: CrmPayload): Promise<CrmSyncResult> {
    if (!config.crm.webhookUrl) throw new Error('CRM_WEBHOOK_URL is not set');
    const res = await fetch(config.crm.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.crm.apiToken ? { Authorization: `Bearer ${config.crm.apiToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`CRM webhook failed: ${res.status}`);
    return { provider: this.provider, reference: config.crm.webhookUrl, syncedAt: new Date().toISOString() };
  }
}

function getConnector(): CrmConnector | null {
  switch (config.crm.provider) {
    case 'webhook':
      return new WebhookCrmConnector();
    case 'hubspot':
    case 'salesforce':
      // First-class connectors land here; until then route these CRMs through
      // the webhook connector (set CRM_PROVIDER=webhook).
      log.warn(`CRM provider "${config.crm.provider}" not yet implemented; configure CRM_PROVIDER=webhook`);
      return null;
    default:
      return null;
  }
}

/** Attach the meeting (recording + notes + insights) to the configured CRM. */
export async function syncToCrm(meeting: TrackedMeeting): Promise<CrmSyncResult | null> {
  const connector = getConnector();
  if (!connector) return null;
  const result = await connector.sync(payloadFor(meeting));
  log.info(`synced meeting ${meeting.id} to ${result.provider}`);
  return result;
}
