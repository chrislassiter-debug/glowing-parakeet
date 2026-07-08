import { createLogger } from '../util/logger';
import type { TranscriptSegment } from '../types';
import { streamGooseReply, streamSpicySuggestions } from './llm';

const log = createLogger('goose');
const MAX_CONTEXT_SEGMENTS = 400;

/**
 * Per-meeting live context for Goose. The rolling transcript here is ephemeral
 * and lives only in memory — it powers live answers even when stored recording
 * is turned off, and is never persisted.
 */
export class GooseLiveSession {
  private segments: TranscriptSegment[] = [];

  constructor(
    readonly meetingId: string,
    private meetingTitle: string,
  ) {}

  setTitle(title: string): void {
    this.meetingTitle = title;
  }

  ingest(segment: TranscriptSegment): void {
    if (!segment.isFinal) return; // keep context built from finalized lines only
    this.segments.push(segment);
    if (this.segments.length > MAX_CONTEXT_SEGMENTS) {
      this.segments.splice(0, this.segments.length - MAX_CONTEXT_SEGMENTS);
    }
  }

  private contextText(): string {
    return this.segments.map((s) => `${s.speaker}: ${s.text}`).join('\n');
  }

  /** Stream Goose's answer to a live question. */
  async *ask(question: string): AsyncGenerator<string> {
    log.info(`Goose Q (${this.meetingId}): ${question.slice(0, 80)}`);
    yield* streamGooseReply({
      transcriptContext: this.contextText(),
      question,
      meetingTitle: this.meetingTitle,
    });
  }

  /** Stream spicy tier-2/3 question suggestions grounded in the live call. */
  async *suggest(): AsyncGenerator<string> {
    log.info(`Goose spicy suggestions (${this.meetingId})`);
    yield* streamSpicySuggestions({
      transcriptContext: this.contextText(),
      meetingTitle: this.meetingTitle,
    });
  }
}

class GooseService {
  private sessions = new Map<string, GooseLiveSession>();

  ensure(meetingId: string, title: string): GooseLiveSession {
    let session = this.sessions.get(meetingId);
    if (!session) {
      session = new GooseLiveSession(meetingId, title);
      this.sessions.set(meetingId, session);
    } else {
      session.setTitle(title);
    }
    return session;
  }

  get(meetingId: string): GooseLiveSession | undefined {
    return this.sessions.get(meetingId);
  }

  end(meetingId: string): void {
    this.sessions.delete(meetingId);
  }
}

export const gooseService = new GooseService();
