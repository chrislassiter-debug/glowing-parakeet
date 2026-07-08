// Device pairing so the mobile app can connect to a running desktop/web
// instance over the LAN. The desktop shows a 6-digit code; the phone enters it
// and receives a bearer token. Tokens are kept in memory for this process.
import crypto from 'node:crypto';

const PAIR_CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes to enter the code
const pendingCodes = new Map(); // code -> { createdAt }
const tokens = new Set(); // issued bearer tokens

function sixDigit() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

// Called by the desktop/web client to display a pairing code.
export function createPairingCode() {
  // prune expired
  const now = Date.now();
  for (const [code, meta] of pendingCodes) {
    if (now - meta.createdAt > PAIR_CODE_TTL_MS) pendingCodes.delete(code);
  }
  let code = sixDigit();
  while (pendingCodes.has(code)) code = sixDigit();
  pendingCodes.set(code, { createdAt: now });
  return { code, expiresInMs: PAIR_CODE_TTL_MS };
}

// Called by the mobile app with the code the user typed. Returns a token.
export function redeemPairingCode(code) {
  const meta = pendingCodes.get(code);
  if (!meta) return null;
  if (Date.now() - meta.createdAt > PAIR_CODE_TTL_MS) {
    pendingCodes.delete(code);
    return null;
  }
  pendingCodes.delete(code);
  const token = crypto.randomBytes(24).toString('hex');
  tokens.add(token);
  return token;
}

export function isValidToken(token) {
  return Boolean(token) && tokens.has(token);
}
