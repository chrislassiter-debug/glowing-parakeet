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
  /** What was conspicuously NOT said: avoided topics, missing stakeholders, hedges. */
  unsaid: string[];
  generatedAt: string;
}

export interface FollowupEmail {
  audience: 'group' | 'individual';
  recipientEmail?: string;
  recipientName?: string;
  persona?: string;
  subject: string;
  body: string;
  draftRef?: string; // Gmail draft id, once created for review
}

export interface FollowupEmails {
  group: FollowupEmail;
  individual: FollowupEmail[];
  generatedAt: string;
}

/** A line of discovery: a pain/gap area with deeper follow-up questions. */
export interface DiscoveryThread {
  topic: string;
  whyItMatters: string; // value framing for pursuing this
  secondLevelQuestions: string[]; // dig into the pain
  thirdLevelQuestions: string[]; // quantify impact / reach the business case
}

export interface DealCoaching {
  informationGaps: string[]; // what we still need to learn
  discoveryThreads: DiscoveryThread[];
  recommendation: 'advance' | 'needs_discovery' | 'disqualify';
  rationale: string;
  nextBestActions: string[];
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
  coaching?: DealCoaching;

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
