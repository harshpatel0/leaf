import { useEffect, useState } from 'react';

import { serviceKey, useServiceKey } from '@/data/connectionsStore';
import type { NativeMediaSession } from '@/native/notifications';
import { cleanArtist } from '@/utils/mediaArtist';

/**
 * Lyrics (LRCLIB - free, no key) and a short overview of the song (Genius - needs a key from Connections)
 * for the track in the Media card. Looked up only when the card is opened, kept for the session.
 */

export interface LyricLine {
  /** Milliseconds into the track; null in lyrics that aren't timed. */
  at: number | null;
  text: string;
}

export interface SongInfo {
  lyrics: LyricLine[] | null;
  /** Genius's description of the song, plain text. */
  overview: string | null;
  /** The Genius page, to open for more. */
  geniusUrl: string | null;
}

const TIMEOUT_MS = 8000;
/** Podcasts, mixes and videos aren't songs: no lookup past this. */
const MAX_SONG_MS = 15 * 60_000;

async function getJson(url: string, headers?: Record<string, string>): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, headers });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

/** "Song (feat. X) - Remastered 2011" → "Song": what a catalogue is likely to know it as. */
function cleanTitle(title: string): string {
  return title
    .replace(/\s*[([][^)\]]*[)\]]/g, '')
    .replace(/\s+-\s+(remaster(ed)?|live|radio edit|single version|mono|stereo|\d{4}).*$/i, '')
    .trim();
}

/** "[01:23.45] words" lines → timed lines; anything else is plain text, one line each. */
export function parseLyrics(synced: string | null | undefined, plain: string | null | undefined): LyricLine[] | null {
  if (synced) {
    const timed: LyricLine[] = [];
    for (const raw of synced.split('\n')) {
      const match = /^\[(\d+):(\d+(?:\.\d+)?)\]\s?(.*)$/.exec(raw);
      if (match) timed.push({ at: Math.round((Number(match[1]) * 60 + Number(match[2])) * 1000), text: match[3].trim() });
    }
    if (timed.length > 0) return timed;
  }
  if (plain && plain.trim()) return plain.split('\n').map((text) => ({ at: null, text: text.trim() }));
  return null;
}

interface LrcRecord {
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
  instrumental?: boolean;
}

async function fetchLyrics(title: string, artist: string, album: string | null, durationMs: number | null): Promise<LyricLine[] | null> {
  const base = 'https://lrclib.net/api';
  const q = new URLSearchParams({ track_name: cleanTitle(title), artist_name: artist });
  if (album) q.set('album_name', album);
  if (durationMs) q.set('duration', String(Math.round(durationMs / 1000)));
  try {
    const exact = (await getJson(`${base}/get?${q}`)) as LrcRecord;
    if (exact.instrumental) return null;
    const lines = parseLyrics(exact.syncedLyrics, exact.plainLyrics);
    if (lines) return lines;
  } catch {
    // Not found exactly: try a search below.
  }
  const found = (await getJson(`${base}/search?${new URLSearchParams({ q: `${artist} ${cleanTitle(title)}` })}`)) as LrcRecord[];
  for (const record of found.slice(0, 5)) {
    const lines = record.instrumental ? null : parseLyrics(record.syncedLyrics, record.plainLyrics);
    if (lines) return lines;
  }
  return null;
}

interface GeniusSearch {
  response?: { hits?: { type: string; result: { id: number; title: string; primary_artist?: { name: string } } }[] };
}
interface GeniusSong {
  response?: { song?: { url?: string; description?: { plain?: string } } };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

async function fetchOverview(title: string, artist: string, token: string): Promise<{ overview: string | null; url: string | null }> {
  const auth = { Authorization: `Bearer ${token}` };
  const search = (await getJson(`https://api.genius.com/search?${new URLSearchParams({ q: `${artist} ${cleanTitle(title)}` })}`, auth)) as GeniusSearch;
  const want = norm(cleanTitle(title));
  const hit = (search.response?.hits ?? []).find(
    (h) => h.type === 'song' && (norm(h.result.title).includes(want) || want.includes(norm(h.result.title))),
  );
  if (!hit) return { overview: null, url: null };
  const song = (await getJson(`https://api.genius.com/songs/${hit.result.id}?text_format=plain`, auth)) as GeniusSong;
  const description = song.response?.song?.description?.plain?.trim();
  // Genius writes "?" when nobody has described the song.
  return { overview: description && description !== '?' ? description : null, url: song.response?.song?.url ?? null };
}

const cache = new Map<string, SongInfo>();

/** What's known about the playing track; null until looked up (and while it can't be, e.g. a podcast). */
export function useSongInfo(session: NativeMediaSession, enabled: boolean): { info: SongInfo | null; loading: boolean } {
  const { artist } = cleanArtist(session.artist);
  const title = session.title;
  const geniusKey = useServiceKey('genius');
  const key = `${artist ?? ''}|${title}|${geniusKey ? 1 : 0}`;
  const song = Boolean(artist) && Boolean(title) && (!session.durationMs || session.durationMs <= MAX_SONG_MS);
  const [state, setState] = useState<{ key: string; info: SongInfo | null; loading: boolean }>({ key, info: cache.get(key) ?? null, loading: false });

  useEffect(() => {
    if (!enabled || !song) return;
    const cached = cache.get(key);
    if (cached) {
      setState({ key, info: cached, loading: false });
      return;
    }
    let cancelled = false;
    setState({ key, info: null, loading: true });
    void (async () => {
      const [lyrics, genius] = await Promise.all([
        fetchLyrics(title, artist ?? '', session.album ?? null, session.durationMs ?? null).catch(() => null),
        (serviceKey('genius') ? fetchOverview(title, artist ?? '', serviceKey('genius') as string) : Promise.resolve({ overview: null, url: null })).catch(
          () => ({ overview: null, url: null }),
        ),
      ]);
      const info: SongInfo = { lyrics, overview: genius.overview, geniusUrl: genius.url };
      cache.set(key, info);
      if (!cancelled) setState({ key, info, loading: false });
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, song, key, title, artist, session.album, session.durationMs]);

  // A different track than the one in `state`: nothing yet.
  return { info: state.key === key ? state.info : (cache.get(key) ?? null), loading: state.key === key ? state.loading : false };
}
