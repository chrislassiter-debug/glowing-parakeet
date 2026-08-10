import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { verifySvixSignature, signSvixPayload } from './svix';

const secret = `whsec_${randomBytes(24).toString('base64')}`;
const payload = JSON.stringify({ event: 'bot.status_change', data: { bot: { id: 'b1' } } });

function nowSec(): string {
  return String(Math.floor(Date.now() / 1000));
}

test('accepts a correctly signed payload', () => {
  const id = 'msg_1';
  const timestamp = nowSec();
  const signature = signSvixPayload({ secret, id, timestamp, payload });
  const verdict = verifySvixSignature({ secret, payload, headers: { id, timestamp, signature } });
  assert.deepEqual(verdict, { valid: true });
});

test('accepts when any of multiple signatures matches (secret rotation)', () => {
  const id = 'msg_1';
  const timestamp = nowSec();
  const good = signSvixPayload({ secret, id, timestamp, payload });
  const stale = signSvixPayload({ secret: `whsec_${randomBytes(24).toString('base64')}`, id, timestamp, payload });
  const verdict = verifySvixSignature({
    secret,
    payload,
    headers: { id, timestamp, signature: `${stale} ${good}` },
  });
  assert.deepEqual(verdict, { valid: true });
});

test('rejects a tampered payload', () => {
  const id = 'msg_1';
  const timestamp = nowSec();
  const signature = signSvixPayload({ secret, id, timestamp, payload });
  const verdict = verifySvixSignature({
    secret,
    payload: payload.replace('b1', 'b2'),
    headers: { id, timestamp, signature },
  });
  assert.equal(verdict.valid, false);
  assert.equal(!verdict.valid && verdict.reason, 'no_signature_match');
});

test('rejects the wrong secret', () => {
  const id = 'msg_1';
  const timestamp = nowSec();
  const signature = signSvixPayload({ secret, id, timestamp, payload });
  const verdict = verifySvixSignature({
    secret: `whsec_${randomBytes(24).toString('base64')}`,
    payload,
    headers: { id, timestamp, signature },
  });
  assert.equal(verdict.valid, false);
});

test('rejects a timestamp outside tolerance (replay protection)', () => {
  const id = 'msg_1';
  const timestamp = String(Math.floor(Date.now() / 1000) - 10 * 60);
  const signature = signSvixPayload({ secret, id, timestamp, payload });
  const verdict = verifySvixSignature({ secret, payload, headers: { id, timestamp, signature } });
  assert.equal(verdict.valid, false);
  assert.equal(!verdict.valid && verdict.reason, 'timestamp_out_of_tolerance');
});

test('rejects missing headers and malformed timestamps', () => {
  assert.equal(verifySvixSignature({ secret, payload, headers: {} }).valid, false);
  const verdict = verifySvixSignature({
    secret,
    payload,
    headers: { id: 'msg_1', timestamp: 'not-a-number', signature: 'v1,AAAA' },
  });
  assert.equal(!verdict.valid && verdict.reason, 'bad_timestamp');
});

test('ignores non-v1 signature entries', () => {
  const id = 'msg_1';
  const timestamp = nowSec();
  const good = signSvixPayload({ secret, id, timestamp, payload });
  const v2 = `v2,${good.slice(3)}`;
  assert.equal(verifySvixSignature({ secret, payload, headers: { id, timestamp, signature: v2 } }).valid, false);
});
