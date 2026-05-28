export type MeetingPlatform = 'zoom' | 'google_meet' | 'microsoft_teams' | 'unknown';

export type BotStatus =
  | 'scheduled' // we plan to send a bot but haven't yet
  | 'joining' // bot dispatched to Recall, joining the call
  | 'in_call' // bot is present in the meeting
  | 'recording' // bot is present and capturing stored media
  | 'live_only' // bot is present, recording off, only powering Goose live
  | 'done' // call ended / bot left
  | 'error';

export interface Attendee {
  email: string;
  displayName?: string;
  organizer?: boolean;
  responseStatus?: string;
}

export interface TranscriptSegment {
  speaker: string;
  text: string;
  startMs: number;
  endMs: number;
  isFinal: boolean;
  receivedAt: string;
}

export interface MeetingNotes {
  summary: string;
  actionItems: string[];
  topics: string[];
  generatedAt: string;
}

export interface CallInsights {
  sentiment: 'positive' | 'neutral' | 'negative' | 'mixed';
  objections: string[];
  competitors: string[];
  risks: string[];
  buyingSignals: string[];
  nextSteps: string[];
  generatedAt: string;
}

export interface FollowupEmail {
  audience: 'group' | 'individual';
  recipientEmail?: string;
  recipientName?: string;
  persona?: string;
  subject: string;
  body: string;
}

export interface FollowupEmails {
  group: FollowupEmail;
  individual: FollowupEmail[];
  generatedAt: string;
}

export interface RecordingExport {
  destination: string;
  location: string;
}

export interface CrmSyncResult {
  provider: string;
  reference: string;
  syncedAt: string;
}

/**
 * A meeting we are tracking. `recordingEnabled` and the live transcript are
 * deliberately decoupled: when recording is off the bot stays in the call and
 * Goose keeps answering from an ephemeral, in-memory transcript context, but we
 * persist nothing to `transcript` and instruct Recall to discard stored media.
 */
export interface TrackedMeeting {
  id: string;
  calendarEventId?: string;
  title: string;
  meetingUrl: string;
  platform: MeetingPlatform;
  startTime: string; // ISO
  endTime?: string; // ISO
  attendees: Attendee[];
  organizerEmail?: string;
  isExternal: boolean;

  botId?: string;
  status: BotStatus;
  recordingEnabled: boolean;

  transcript: TranscriptSegment[]; // persisted only while recordingEnabled
  notes?: MeetingNotes;
  insights?: CallInsights;
  followupEmails?: FollowupEmails;

  recordingUrl?: string; // Recall download URL (time-limited)
  recordingExports?: RecordingExport[];
  crmSync?: CrmSyncResult;

  createdAt: string;
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  start?: string;
  end?: string;
  attendees: Attendee[];
  organizerEmail?: string;
  hangoutLink?: string;
  location?: string;
  description?: string;
  conferenceUrls: string[];
}
