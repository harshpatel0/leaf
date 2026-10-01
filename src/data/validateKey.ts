import type { ServiceId } from '@/data/connectionsStore';
import { tagged } from '@/data/requestLog';

/** What testing a key found: it works, the service turned it down (with why), or the service couldn't be reached. */
export type KeyCheck = { state: 'ok' } | { state: 'bad'; message: string } | { state: 'unreachable'; message: string };

const TIMEOUT_MS = 8000;

async function status(url: string, headers?: Record<string, string>): Promise<number> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return (await fetch(url, { signal: controller.signal, headers })).status;
  } finally {
    clearTimeout(timer);
  }
}

/** Services whose keys can be tested with one cheap request, and how: a status that means "rejected" / "accepted". */
const TESTS: Partial<Record<ServiceId, (key: string) => Promise<number>>> = {
  genius: (key) => status('https://api.genius.com/search?q=a', { Authorization: `Bearer ${key}` }),
  youtube: (key) => status(`https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key=${encodeURIComponent(key)}`),
  tomtom: (key) => status(`https://api.tomtom.com/map/1/tile/basic/main/0/0/0.png?key=${encodeURIComponent(key)}`),
  // A long "eyJ…" token is the v4 read access token; anything else is the v3 key.
  tmdb: (key) =>
    key.startsWith('eyJ')
      ? status('https://api.themoviedb.org/3/configuration', { Authorization: `Bearer ${key}` })
      : status(`https://api.themoviedb.org/3/configuration?api_key=${encodeURIComponent(key)}`),
};

/** Whether this service's key can be tested here. */
export const canValidate = (id: ServiceId) => id in TESTS;

/** Tests a key against its service; null when there's no cheap way to (the key is just kept). */
export async function validateKey(id: ServiceId, key: string): Promise<KeyCheck | null> {
  const test = TESTS[id];
  if (!test) return null;
  try {
    const code = await tagged({ invocation: 'manual', purpose: 'Key check' }, () => test(key.trim()));
    if (code >= 200 && code < 300) return { state: 'ok' };
    if (code === 400 || code === 401 || code === 403) return { state: 'bad', message: 'The service rejected this key - check you copied the right one' };
    return { state: 'unreachable', message: `Couldn’t check it (HTTP ${code})` };
  } catch {
    return { state: 'unreachable', message: 'Couldn’t reach the service to check it' };
  }
}
