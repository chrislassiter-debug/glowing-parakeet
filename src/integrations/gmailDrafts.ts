import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { config } from '../config/env';
import { createLogger } from '../util/logger';
import type { Attendee, FollowupEmail, FollowupEmails } from '../types';

const log = createLogger('gmail');

function authClient(): OAuth2Client {
  const auth = new OAuth2Client(config.google.clientId, config.google.clientSecret, config.google.redirectUri);
  auth.setCredentials({ refresh_token: config.google.refreshToken });
  return auth;
}

/** RFC 2047 encode a header value if it contains non-ASCII characters. */
function encodeHeader(value: string): string {
  if (/^[\x00-\x7F]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function toRawMessage(to: string, subject: string, body: string): string {
  const mime = [
    `To: ${to}`,
    `Subject: ${encodeHeader(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    Buffer.from(body, 'utf8').toString('base64'),
  ].join('\r\n');
  return Buffer.from(mime, 'utf8').toString('base64url');
}

/**
 * Create Gmail drafts (in the synced account) for the generated follow-up
 * emails so a human can review and send them. Returns the same emails annotated
 * with their draft ids. Never throws — failures are logged and skipped.
 */
export async function createGmailDrafts(
  emails: FollowupEmails,
  attendees: Attendee[],
): Promise<FollowupEmails> {
  if (!config.followup.gmailDrafts || !config.features.calendar) return emails;

  const gmail = google.gmail({ version: 'v1', auth: authClient() });
  const groupTo = attendees.map((a) => a.email).filter(Boolean).join(', ');

  const draft = async (email: FollowupEmail, to: string): Promise<FollowupEmail> => {
    if (!to) return email;
    try {
      const res = await gmail.users.drafts.create({
        userId: 'me',
        requestBody: { message: { raw: toRawMessage(to, email.subject, email.body) } },
      });
      log.info(`created Gmail draft ${res.data.id} for ${to}`);
      return { ...email, draftRef: res.data.id ?? undefined };
    } catch (err) {
      log.error(`failed to create Gmail draft for ${to}`, err);
      return email;
    }
  };

  return {
    ...emails,
    group: await draft(emails.group, groupTo),
    individual: await Promise.all(
      emails.individual.map((e) => draft(e, e.recipientEmail ?? '')),
    ),
  };
}
