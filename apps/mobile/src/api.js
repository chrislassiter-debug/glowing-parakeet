// Talks to a running Aiuto.live desktop/web instance over the LAN.
// Pairing: the desktop shows a 6-digit code; the phone submits it here and gets
// a bearer token stored on the device.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY_URL = 'aiuto.serverUrl';
const KEY_TOKEN = 'aiuto.token';

export async function loadConnection() {
  const [serverUrl, token] = await Promise.all([
    AsyncStorage.getItem(KEY_URL),
    AsyncStorage.getItem(KEY_TOKEN),
  ]);
  return { serverUrl, token };
}

export async function saveConnection(serverUrl, token) {
  await AsyncStorage.multiSet([[KEY_URL, serverUrl], [KEY_TOKEN, token]]);
}

export async function forgetConnection() {
  await AsyncStorage.multiRemove([KEY_URL, KEY_TOKEN]);
}

function normalizeUrl(raw) {
  let u = raw.trim();
  if (!/^https?:\/\//.test(u)) u = `http://${u}`;
  return u.replace(/\/+$/, '');
}

// Exchange a pairing code for a token against the given server URL.
export async function pair(serverUrlRaw, code) {
  const serverUrl = normalizeUrl(serverUrlRaw);
  const res = await fetch(`${serverUrl}/api/pair/redeem`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Pairing failed');
  await saveConnection(serverUrl, data.token);
  return { serverUrl, token: data.token, name: data.name };
}

// Send the conversation and get the assistant's reply (non-streaming).
export async function chat(serverUrl, token, messages) {
  const res = await fetch(`${serverUrl}/api/chat/complete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ messages }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Chat failed');
  return data.reply;
}
