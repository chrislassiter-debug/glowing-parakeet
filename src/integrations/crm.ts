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

/**
 * Salesforce connector. Logs the meeting as a completed Task (the standard
 * activity object), optionally related to an Account/Opportunity via WhatId,
 * with the recording links, notes, and insights in the description.
 */
class SalesforceConnector implements CrmConnector {
  readonly provider = 'salesforce';

  async sync(payload: CrmPayload): Promise<CrmSyncResult> {
    const sf = config.crm.salesforce;
    if (!sf.instanceUrl || !sf.accessToken) {
      throw new Error('SALESFORCE_INSTANCE_URL and SALESFORCE_ACCESS_TOKEN are required');
    }

    const task = {
      Subject: `Meeting: ${payload.title}`,
      Status: 'Completed',
      ActivityDate: payload.startTime.slice(0, 10),
      Description: buildDescription(payload),
      ...(sf.defaultWhatId ? { WhatId: sf.defaultWhatId } : {}),
    };

    const url = `${sf.instanceUrl.replace(/\/$/, '')}/services/data/${sf.apiVersion}/sobjects/Task`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sf.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(task),
    });
    if (!res.ok) throw new Error(`Salesforce Task create failed: ${res.status} ${await res.text()}`);
    const created = (await res.json()) as { id?: string };
    const reference = `${sf.instanceUrl.replace(/\/$/, '')}/${created.id ?? ''}`;
    return { provider: this.provider, reference, syncedAt: new Date().toISOString() };
  }
}

function buildDescription(p: CrmPayload): string {
  const lines: string[] = [];
  if (p.summary) lines.push(p.summary, '');
  if (p.actionItems?.length) lines.push('Action items:', ...p.actionItems.map((a) => `- ${a}`), '');
  if (p.insights) {
    lines.push(`Sentiment: ${p.insights.sentiment}`);
    if (p.insights.nextSteps.length) lines.push('Next steps:', ...p.insights.nextSteps.map((s) => `- ${s}`));
    if (p.insights.risks.length) lines.push('Risks:', ...p.insights.risks.map((s) => `- ${s}`));
  }
  if (p.recordingExports.length) {
    lines.push('', 'Recording:', ...p.recordingExports.map((e) => `- ${e.destination}: ${e.location}`));
  } else if (p.recordingUrl) {
    lines.push('', `Recording: ${p.recordingUrl}`);
  }
  return lines.join('\n').slice(0, 31_000); // Salesforce Task.Description limit is 32k
}

function getConnector(): CrmConnector | null {
  switch (config.crm.provider) {
    case 'webhook':
      return new WebhookCrmConnector();
    case 'salesforce':
      return new SalesforceConnector();
    case 'hubspot':
      // First-class HubSpot connector lands here; until then route through the
      // webhook connector (set CRM_PROVIDER=webhook).
      log.warn('HubSpot connector not yet implemented; configure CRM_PROVIDER=webhook');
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
