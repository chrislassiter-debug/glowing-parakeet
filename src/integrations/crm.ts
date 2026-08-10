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

/**
 * HubSpot connector. Logs the meeting as a Note (an engagement) and associates
 * it with any attendee contacts found by email. Recording links, notes, and
 * insights go in the note body.
 */
class HubSpotConnector implements CrmConnector {
  readonly provider = 'hubspot';
  private readonly base = 'https://api.hubapi.com';

  async sync(payload: CrmPayload): Promise<CrmSyncResult> {
    const token = config.crm.hubspot.accessToken;
    if (!token) throw new Error('HUBSPOT_ACCESS_TOKEN is required');
    const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    const note = (await this.post('/crm/v3/objects/notes', auth, {
      properties: {
        hs_timestamp: String(new Date(payload.startTime).getTime()),
        hs_note_body: htmlBody(payload),
      },
    })) as { id?: string };
    const noteId = note.id;

    // Best-effort association to attendee contacts (skip any we can't resolve).
    if (noteId) {
      for (const attendee of payload.attendees) {
        const contactId = await this.findContactId(attendee.email, auth).catch(() => null);
        if (contactId) await this.associate(noteId, contactId, auth).catch(() => undefined);
      }
    }

    return {
      provider: this.provider,
      reference: noteId ? `${this.base}/crm/v3/objects/notes/${noteId}` : this.base,
      syncedAt: new Date().toISOString(),
    };
  }

  private async findContactId(email: string, auth: Record<string, string>): Promise<string | null> {
    if (!email) return null;
    const res = (await this.post('/crm/v3/objects/contacts/search', auth, {
      filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: email }] }],
      properties: ['email'],
      limit: 1,
    })) as { results?: { id: string }[] };
    return res.results?.[0]?.id ?? null;
  }

  private async associate(noteId: string, contactId: string, auth: Record<string, string>): Promise<void> {
    // v4 default association between a note and a contact.
    await this.put(`/crm/v4/objects/notes/${noteId}/associations/default/contacts/${contactId}`, auth);
  }

  private async post(path: string, auth: Record<string, string>, body: unknown): Promise<unknown> {
    const res = await fetch(`${this.base}${path}`, { method: 'POST', headers: auth, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(`HubSpot ${path} failed: ${res.status} ${await res.text()}`);
    return res.json();
  }

  private async put(path: string, auth: Record<string, string>): Promise<void> {
    const res = await fetch(`${this.base}${path}`, { method: 'PUT', headers: auth });
    if (!res.ok) throw new Error(`HubSpot ${path} failed: ${res.status}`);
  }
}

function htmlBody(p: CrmPayload): string {
  return buildDescription(p)
    .split('\n')
    .map((l) => escapeHtml(l))
    .join('<br>');
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c);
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
      return new HubSpotConnector();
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
