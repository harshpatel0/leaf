import { useEffect, useState } from 'react';
import { create } from 'zustand';

import { serviceKey, useServiceKey } from '@/data/connectionsStore';
import { mmkvStorage } from '@/data/storage';
import type { NativeMediaSession } from '@/native/notifications';
import { cleanArtist } from '@/utils/mediaArtist';

/**
 * Lyrics (free providers, no keys: LRCLIB, then lyrics.ovh) and a short overview of the song (Genius - needs a key from Connections)
 * for the track in the Media card. Looked up only when the card is opened, kept for the session.
 */

export interface LyricLine {
  /** Milliseconds into the track; null in lyrics that aren't timed. */
  at: number | null;
  text: string;
}

interface SongInfo {
  lyrics: LyricLine[] | null;
  /** Genius's description of the song, plain text. */
  overview: string | null;
  /** The Genius page, to open for more. */
  geniusUrl: string | null;
  /** What went wrong looking it up ("LRCLIB: HTTP 403", "Genius: timed out"); empty when every provider answered. A lookup with problems isn't kept, so it's tried again. */
  problems: string[];
}

const TIMEOUT_MS = 8000;
/** Podcasts, mixes and videos aren't songs: no lookup past this. */
const MAX_SONG_MS = 15 * 60_000;

/** The song isn't in that catalogue (HTTP 404) - an answer, not a failure. */
class NotFound extends Error {}

/** Says who we are, as LRCLIB asks of its clients. */
const CLIENT_HEADERS = { 'User-Agent': 'Leaf launcher (Android)' };

async function getJson(url: string, headers?: Record<string, string>): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { ...CLIENT_HEADERS, ...headers } });
    if (response.status === 404) throw new NotFound('not found');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('timed out');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** "Song (feat. X) - Remastered 2011" → "Song": what a catalogue is likely to know it as. */
function cleanTitle(title: string): string {
  const clean = title
    .replace(/\s*[([][^)\]]*[)\]]/g, '')
    .replace(/\s+-\s+(remaster(ed)?|live|radio edit|single version|mono|stereo|\d{4}).*$/i, '')
    .trim();
  // "(Untitled)" is all brackets: that is its name.
  return clean || title.trim();
}

/** "[01:23.45] words" lines → timed lines; anything else is plain text, one line each. */
function parseLyrics(synced: string | null | undefined, plain: string | null | undefined): LyricLine[] | null {
  if (synced) {
    const timed: LyricLine[] = [];
    for (const raw of synced.split(/\r?\n/)) {
      // A repeated line can carry several times: "[00:12.00][01:15.00] words".
      const match = /^((?:\[\d+:\d+(?:\.\d+)?\])+)\s?(.*)$/.exec(raw);
      if (!match) continue;
      for (const [, m, s] of match[1].matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) timed.push({ at: Math.round((Number(m) * 60 + Number(s)) * 1000), text: match[2].trim() });
    }
    if (timed.length > 0) return timed.sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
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
    // Not found exactly (or a hiccup): the search below tries again and reports a real failure.
  }
  const found = (await getJson(`${base}/search?${new URLSearchParams({ q: `${artist} ${cleanTitle(title)}` })}`)) as LrcRecord[];
  for (const record of found.slice(0, 5)) {
    const lines = record.instrumental ? null : parseLyrics(record.syncedLyrics, record.plainLyrics);
    if (lines) return lines;
  }
  return null;
}

/** Letters and digits only. Just punctuation goes: names in other scripts must stay, or every Japanese title would be the same "". */
const norm = (s: string) => s.toLowerCase().replace(/[\s!-/:-@[-`{-~\u00a1-\u00bf\u2010-\u2027\u2030-\u205e]+/g, '');

/** lyrics.ovh (free, no key): plain text only, so it can't follow the song - the last resort. */
async function fetchLyricsOvh(title: string, artist: string): Promise<LyricLine[] | null> {
  const reply = (await getJson(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(cleanTitle(title))}`)) as { lyrics?: string };
  return parseLyrics(null, reply.lyrics?.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n'));
}

/** Each provider in turn until one has the song: timed lyrics from LRCLIB first, plain text from lyrics.ovh last. */
async function findLyrics(title: string, artist: string, album: string | null, durationMs: number | null): Promise<{ lines: LyricLine[] | null; problems: string[] }> {
  const providers: [string, () => Promise<LyricLine[] | null>][] = [
    ['LRCLIB', () => fetchLyrics(title, artist, album, durationMs)],
    ['lyrics.ovh', () => fetchLyricsOvh(title, artist)],
  ];
  const problems: string[] = [];
  for (const [name, provider] of providers) {
    try {
      const lines = await provider();
      if (lines) return { lines, problems: [] };
    } catch (e) {
      if (!(e instanceof NotFound)) problems.push(`${name}: ${e instanceof Error ? e.message : 'failed'}`);
    }
  }
  return { lines: null, problems };
}

interface GeniusSearch {
  response?: { hits?: { type: string; result: { id: number; title: string; primary_artist?: { name: string } } }[] };
}
interface GeniusSong {
  response?: { song?: { url?: string; description?: { plain?: string } } };
}

async function fetchOverview(title: string, artist: string, token: string): Promise<{ overview: string | null; url: string | null }> {
  const auth = { Authorization: `Bearer ${token}` };
  const search = (await getJson(`https://api.genius.com/search?${new URLSearchParams({ q: `${artist} ${cleanTitle(title)}` })}`, auth)) as GeniusSearch;
  const want = norm(cleanTitle(title));
  const hit = (search.response?.hits ?? []).find(
    (h) => {
      const got = norm(h.result.title);
      return h.type === 'song' && want !== '' && got !== '' && (got.includes(want) || want.includes(got));
    },
  );
  if (!hit) return { overview: null, url: null };
  const song = (await getJson(`https://api.genius.com/songs/${hit.result.id}?text_format=plain`, auth)) as GeniusSong;
  const description = song.response?.song?.description?.plain?.trim();
  // Genius writes "?" when nobody has described the song.
  return { overview: description && description !== '?' ? description : null, url: song.response?.song?.url ?? null };
}

// ------------------------------------------------------------------ what's been found, kept on the phone

/** Lyrics and Genius overviews that were found are kept (the newest few hundred), so a song is only looked up once, ever. */
const SAVED_KEY = 'canopy.songCache.v1';
const SAVED_MAX = 300;

interface Saved {
  lyrics: Record<string, { at: number; lines: LyricLine[] }>;
  genius: Record<string, { at: number; overview: string; url: string | null }>;
}

let saved: Saved | null = null;

/** What's kept, for Settings → Card data: how many lyrics and Genius summaries, and about how much room they take. */
export const useSongCacheStats = create<{ lyrics: number; summaries: number; bytes: number }>(() => ({ lyrics: 0, summaries: 0, bytes: 0 }));

/** Counts what's kept (reads it from the phone the first time). Cheap; call whenever the numbers are about to be shown. */
export function refreshSongCacheStats(): void {
  const current = loadSaved();
  let bytes = 0;
  try {
    // Characters, which for lyrics (nearly all one byte each) is close enough to say "about".
    bytes = JSON.stringify(current).length;
  } catch {
    bytes = 0;
  }
  const lyrics = Object.keys(current.lyrics).length;
  const summaries = Object.keys(current.genius).length;
  useSongCacheStats.setState({ lyrics, summaries, bytes: lyrics + summaries === 0 ? 0 : bytes });
}

/** Forgets every kept lyric and summary (they're looked up again when a song next plays). */
export function clearSongCache(): void {
  saved = { lyrics: {}, genius: {} };
  cache.clear();
  try {
    mmkvStorage.removeItem(SAVED_KEY);
  } catch {
    // Nothing kept anyway.
  }
  refreshSongCacheStats();
}

function loadSaved(): Saved {
  if (saved) return saved;
  try {
    const raw = mmkvStorage.getItem(SAVED_KEY) as string | null;
    saved = raw ? { lyrics: {}, genius: {}, ...(JSON.parse(raw) as Partial<Saved>) } : { lyrics: {}, genius: {} };
  } catch {
    saved = { lyrics: {}, genius: {} };
  }
  return saved;
}

/** A kept "nothing found" is believed for a week, then asked again. */
const NEGATIVE_MS = 7 * 86_400_000;
function usable<T extends { at: number }>(entry: T | undefined, hasContent: (entry: T) => boolean): T | undefined {
  if (!entry) return undefined;
  return hasContent(entry) || Date.now() - entry.at < NEGATIVE_MS ? entry : undefined;
}

function keepNewest<T extends { at: number }>(entries: Record<string, T>): Record<string, T> {
  const all = Object.entries(entries);
  if (all.length <= SAVED_MAX) return entries;
  return Object.fromEntries(all.sort((a, b) => b[1].at - a[1].at).slice(0, SAVED_MAX));
}

function save(update: (current: Saved) => void) {
  const current = loadSaved();
  update(current);
  current.lyrics = keepNewest(current.lyrics);
  current.genius = keepNewest(current.genius);
  try {
    mmkvStorage.setItem(SAVED_KEY, JSON.stringify(current));
  } catch {
    // Kept for this session only.
  }
  refreshSongCacheStats();
}

const songKey = (artist: string, title: string) => `${norm(artist)}|${norm(cleanTitle(title))}`;

const cache = new Map<string, SongInfo>();
/** Lookups under way, so two views of the same track (the card and At a Glance) share one. */
const lookups = new Map<string, Promise<SongInfo>>();

/** What's known about the playing track; null until looked up (and while it can't be, e.g. a podcast). */
export function useSongInfo(session: NativeMediaSession, enabled: boolean, auto: boolean): { info: SongInfo | null; loading: boolean; held: boolean; missing: { lyrics: boolean; genius: boolean }; fetchNow: () => void } {
  const { artist } = cleanArtist(session.artist);
  const title = session.title;
  const geniusKey = useServiceKey('genius');
  const key = `${artist ?? ''}|${title}|${geniusKey ? 1 : 0}`;
  const song = Boolean(artist) && Boolean(title) && (!session.durationMs || session.durationMs <= MAX_SONG_MS);
  // The song the person pressed "Get lyrics" for: nothing is sent for a song before that, unless auto-fetch is on.
  const [asked, setAsked] = useState<string | null>(null);
  const [state, setState] = useState<{ key: string; info: SongInfo | null; loading: boolean; missing?: { lyrics: boolean; genius: boolean } }>({ key, info: cache.get(key) ?? null, loading: false });

  useEffect(() => {
    if (!enabled || !song) return;
    const cached = cache.get(key);
    if (cached) {
      setState({ key, info: cached, loading: false });
      return;
    }
    let cancelled = false;
    const id = songKey(artist ?? '', title);
    const kept = loadSaved();
    const keptLyrics = usable(kept.lyrics[id], (e) => e.lines.length > 0);
    const keptGenius = usable(kept.genius[id], (e) => e.overview.length > 0);
    // Anything not already on the phone means asking a server about this song: only when allowed or asked.
    const missing = { lyrics: !keptLyrics, genius: !!serviceKey('genius') && !keptGenius };
    if ((missing.lyrics || missing.genius) && !auto && asked !== key) {
      const partial: SongInfo | null =
        keptLyrics?.lines.length || keptGenius?.overview
          ? { lyrics: keptLyrics?.lines.length ? (keptLyrics.lines as LyricLine[]) : null, overview: keptGenius?.overview || null, geniusUrl: keptGenius?.url ?? null, problems: [] }
          : null;
      setState({ key, info: partial, loading: false, missing });
      return;
    }
    setState({ key, info: null, loading: true });
    const lookup = `${key}|${session.durationMs ?? ''}`;
    const look = async (): Promise<SongInfo> => {
      const [found, genius] = await Promise.all([
        // What was found before isn't asked for again.
        keptLyrics
          ? Promise.resolve({ lines: keptLyrics.lines.length ? (keptLyrics.lines as LyricLine[]) : null, problems: [] as string[] })
          : findLyrics(title, artist ?? '', session.album ?? null, session.durationMs ?? null),
        keptGenius
          ? Promise.resolve({ overview: (keptGenius.overview || null) as string | null, url: keptGenius.url, problem: null as string | null })
          : (serviceKey('genius')
              ? fetchOverview(title, artist ?? '', serviceKey('genius') as string).then((o) => ({ ...o, problem: null as string | null }))
              : Promise.resolve({ overview: null, url: null, problem: null as string | null })
            ).catch((e) => ({ overview: null, url: null, problem: `Genius: ${e instanceof Error ? e.message : 'failed'}` })),
      ]);
      // A clean "nothing found" is kept too (for a week), so a song with no lyrics doesn't ask every time the card opens.
      const askedGenius = !!serviceKey('genius');
      const learnLyrics = !keptLyrics && (found.lines || found.problems.length === 0);
      const learnGenius = !keptGenius && askedGenius && (genius.overview || !genius.problem);
      if (learnLyrics || learnGenius) {
        save((current) => {
          if (learnLyrics) current.lyrics[id] = { at: Date.now(), lines: found.lines ?? [] };
          if (learnGenius) current.genius[id] = { at: Date.now(), overview: genius.overview ?? '', url: genius.url };
        });
      }
      const problems = [...found.problems, ...(genius.problem ? [genius.problem] : [])];
      const info: SongInfo = { lyrics: found.lines, overview: genius.overview, geniusUrl: genius.url, problems };
      // A lookup that hit a problem isn't remembered: it's tried again next time the card opens.
      if (problems.length === 0) cache.set(key, info);
      return info;
    };
    let running = lookups.get(lookup);
    if (!running) {
      running = look().finally(() => lookups.delete(lookup));
      lookups.set(lookup, running);
    }
    running.then((info) => !cancelled && setState({ key, info, loading: false })).catch(() => !cancelled && setState({ key, info: null, loading: false }));
    return () => {
      cancelled = true;
    };
  }, [enabled, song, key, title, artist, session.album, session.durationMs, auto, asked]);

  // A different track than the one in `state`: nothing yet.
  const current = state.key === key;
  return {
    info: current ? state.info : (cache.get(key) ?? null),
    loading: current ? state.loading : false,
    held: current && !!state.missing && enabled && song,
    missing: (current && state.missing) || { lyrics: false, genius: false },
    fetchNow: () => setAsked(key),
  };
}
