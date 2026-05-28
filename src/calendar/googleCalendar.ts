import { google, type calendar_v3 } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { config } from '../config/env';
import { createLogger } from '../util/logger';
import type { Attendee, CalendarEvent } from '../types';
import { extractConferenceUrls } from './meetingDetector';

const log = createLogger('gcal');

export class GoogleCalendarClient {
  private oauth: OAuth2Client;

  constructor() {
    this.oauth = new google.auth.OAuth2(
      config.google.clientId,
      config.google.clientSecret,
      config.google.redirectUri,
    );
    if (config.google.refreshToken) {
      this.oauth.setCredentials({ refresh_token: config.google.refreshToken });
    }
  }

  get enabled(): boolean {
    return config.features.calendar;
  }

  /** URL to send a user to in order to grant calendar read access. */
  authUrl(): string {
    return this.oauth.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: [
        'https://www.googleapis.com/auth/calendar.events.readonly',
        'https://www.googleapis.com/auth/calendar.readonly',
        // Upload exported recordings to Google Drive (files the app creates).
        'https://www.googleapis.com/auth/drive.file',
        // Create follow-up email drafts for human review.
        'https://www.googleapis.com/auth/gmail.compose',
      ],
    });
  }

  /** Exchange an OAuth code for tokens (one-time setup to obtain a refresh token). */
  async exchangeCode(code: string): Promise<{ refreshToken?: string }> {
    const { tokens } = await this.oauth.getToken(code);
    this.oauth.setCredentials(tokens);
    return { refreshToken: tokens.refresh_token ?? undefined };
  }

  /** Fetch events between now and `lookaheadMinutes` from now. */
  async listUpcomingEvents(lookaheadMinutes: number): Promise<CalendarEvent[]> {
    if (!this.enabled) return [];
    const calendar = google.calendar({ version: 'v3', auth: this.oauth });
    const now = new Date();
    const timeMax = new Date(now.getTime() + lookaheadMinutes * 60_000);

    const res = await calendar.events.list({
      calendarId: 'primary',
      timeMin: now.toISOString(),
      timeMax: timeMax.toISOString(),
      singleEvents: true,
      orderBy: 'startTime',
      maxResults: 50,
    });

    const items = res.data.items ?? [];
    log.debug(`fetched ${items.length} upcoming events`);
    return items.filter((e) => e.status !== 'cancelled').map(toCalendarEvent);
  }
}

function toCalendarEvent(e: calendar_v3.Schema$Event): CalendarEvent {
  const attendees: Attendee[] = (e.attendees ?? [])
    .filter((a) => !a.resource && a.email)
    .map((a) => ({
      email: (a.email ?? '').toLowerCase(),
      displayName: a.displayName ?? undefined,
      organizer: a.organizer ?? undefined,
      responseStatus: a.responseStatus ?? undefined,
    }));

  return {
    id: e.id ?? '',
    title: e.summary ?? '(no title)',
    start: e.start?.dateTime ?? e.start?.date ?? undefined,
    end: e.end?.dateTime ?? e.end?.date ?? undefined,
    attendees,
    organizerEmail: e.organizer?.email?.toLowerCase(),
    hangoutLink: e.hangoutLink ?? undefined,
    location: e.location ?? undefined,
    description: e.description ?? undefined,
    conferenceUrls: extractConferenceUrls(e),
  };
}

export const googleCalendarClient = new GoogleCalendarClient();
