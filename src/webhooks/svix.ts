import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Verify a Svix webhook signature (the scheme Recall.ai uses to sign
 * webhooks; see https://docs.svix.com/receiving/verifying-payloads/how-manual).
 *
 * The signed content is `${svix-id}.${svix-timestamp}.${rawBody}`, HMAC-SHA256
 * with the base64-decoded portion of the `whsec_...` secret, base64-encoded.
 * The `svix-signature` header holds space-separated `v1,<base64>` entries
 * (multiple during secret rotation); verification passes if any matches.
 */

export const DEFAULT_TOLERANCE_SECONDS = 5 * 60;

export interface SvixHeaders {
  id?: string;
  timestamp?: string;
  signature?: string;
}

export type SvixVerdict =
  | { valid: true }
  | { valid: false; reason: 'missing_headers' | 'bad_timestamp' | 'timestamp_out_of_tolerance' | 'no_signature_match' };

export function verifySvixSignature(args: {
  secret: string;
  payload: Buffer | string;
  headers: SvixHeaders;
  toleranceSeconds?: number;
  nowMs?: number;
}): SvixVerdict {
  const { id, timestamp, signature } = args.headers;
  if (!id || !timestamp || !signature) return { valid: false, reason: 'missing_headers' };

  const timestampSec = Number(timestamp);
  if (!Number.isFinite(timestampSec)) return { valid: false, reason: 'bad_timestamp' };

  const tolerance = args.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  const nowSec = (args.nowMs ?? Date.now()) / 1000;
  if (Math.abs(nowSec - timestampSec) > tolerance) {
    return { valid: false, reason: 'timestamp_out_of_tolerance' };
  }

  const key = Buffer.from(args.secret.startsWith('whsec_') ? args.secret.slice(6) : args.secret, 'base64');
  const payload = typeof args.payload === 'string' ? Buffer.from(args.payload, 'utf8') : args.payload;
  const expected = createHmac('sha256', key)
    .update(`${id}.${timestamp}.`)
    .update(payload)
    .digest();

  for (const entry of signature.split(' ')) {
    const [version, sig] = entry.split(',', 2);
    if (version !== 'v1' || !sig) continue;
    const candidate = Buffer.from(sig, 'base64');
    if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) {
      return { valid: true };
    }
  }
  return { valid: false, reason: 'no_signature_match' };
}

/** Build a valid signature header for a payload — used by tests and local tooling. */
export function signSvixPayload(args: {
  secret: string;
  id: string;
  timestamp: string;
  payload: Buffer | string;
}): string {
  const key = Buffer.from(args.secret.startsWith('whsec_') ? args.secret.slice(6) : args.secret, 'base64');
  const payload = typeof args.payload === 'string' ? Buffer.from(args.payload, 'utf8') : args.payload;
  const sig = createHmac('sha256', key)
    .update(`${args.id}.${args.timestamp}.`)
    .update(payload)
    .digest('base64');
  return `v1,${sig}`;
}
