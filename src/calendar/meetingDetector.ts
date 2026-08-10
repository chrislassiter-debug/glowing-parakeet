import type { calendar_v3 } from 'googleapis';
import { config } from '../config/env';
import type { Attendee, CalendarEvent, MeetingPlatform } from '../types';

const URL_PATTERNS: { platform: MeetingPlatform; regex: RegExp }[] = [
  { platform: 'zoom', regex: /https?:\/\/[\w.-]*zoom\.us\/[^\s"'<>]+/i },
  { platform: 'google_meet', regex: /https?:\/\/meet\.google\.com\/[^\s"'<>]+/i },
  {
    platform: 'microsoft_teams',
    regex: /https?:\/\/teams\.microsoft\.com\/[^\s"'<>]+/i,
  },
];

/** Pull every conferencing URL we can find on a calendar event. */
export function extractConferenceUrls(e: calendar_v3.Schema$Event): string[] {
  const found = new Set<string>();
  if (e.hangoutLink) found.add(e.hangoutLink);

  for (const entry of e.conferenceData?.entryPoints ?? []) {
    if (entry.entryPointType === 'video' && entry.uri) found.add(entry.uri);
  }

  const haystack = `${e.location ?? ''}\n${e.description ?? ''}`;
  for (const { regex } of URL_PATTERNS) {
    const match = haystack.match(regex);
    if (match) found.add(match[0]);
  }
  return [...found];
}

export function detectPlatform(url: string): MeetingPlatform {
  for (const { platform, regex } of URL_PATTERNS) {
    if (regex.test(url)) return platform;
  }
  return 'unknown';
}

function domainOf(email: string): string {
  return email.split('@')[1]?.toLowerCase() ?? '';
}

/**
 * A meeting is "external" when at least one human attendee is outside our
 * internal domains. Solo events and fully-internal meetings are skipped.
 */
export function isExternalMeeting(attendees: Attendee[], organizerEmail?: string): boolean {
  const internal = config.google.internalDomains;
  if (internal.length === 0) return attendees.length > 1; // no domains configured: best-effort

  const emails = new Set<string>();
  for (const a of attendees) if (a.email) emails.add(a.email);
  if (organizerEmail) emails.add(organizerEmail);
  if (emails.size <= 1) return false;

  for (const email of emails) {
    const domain = domainOf(email);
    if (domain && !internal.includes(domain)) return true;
  }
  return false;
}

export interface DetectedMeeting {
  event: CalendarEvent;
  meetingUrl: string;
  platform: MeetingPlatform;
  isExternal: boolean;
}

/** Resolve a calendar event into a joinable meeting, or null if not joinable. */
export function detectMeeting(event: CalendarEvent): DetectedMeeting | null {
  const meetingUrl = event.conferenceUrls[0];
  if (!meetingUrl) return null;
  return {
    event,
    meetingUrl,
    platform: detectPlatform(meetingUrl),
    isExternal: isExternalMeeting(event.attendees, event.organizerEmail),
  };
}
