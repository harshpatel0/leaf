import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { Bookmark, Check, ChevronLeft, Eye, Minus, Plus, Popcorn, Search, Star, Trash2, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useServiceKey } from '@/data/connectionsStore';
import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { ConnectionsRow, SettingRow, SmallButton, TextSetting } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import {
  fetchDetails,
  fetchSeason,
  imageUrl,
  searchTitles,
  TMDB_LOGO,
  TMDB_NOTICE,
  TMDB_URL,
  type EpisodeInfo,
  type SeasonInfo,
  type TitleDetails,
  type TitleHit,
} from '@/root/widgets/popcorn/tmdb';
import { ChipScroll } from '@/ui/ChipScroll';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

export type ListKey = 'watching' | 'watchlist' | 'watched';

const LISTS: { key: ListKey; label: string; Icon: typeof Eye; empty: string }[] = [
  { key: 'watching', label: 'Watching', Icon: Eye, empty: 'Nothing on right now. Pick something off the watchlist and grab the popcorn.' },
  { key: 'watchlist', label: 'Watchlist', Icon: Bookmark, empty: 'The watchlist’s empty - search for something to save for later.' },
  { key: 'watched', label: 'Watched', Icon: Check, empty: 'Nothing watched yet. The popcorn’s getting cold.' },
];

/** A title in your library. */
export interface SavedTitle extends TitleDetails {
  list: ListKey;
  addedAt: number;
  /** When it was last touched (moved list, next episode): the most recent comes first. */
  touchedAt: number;
  fetchedAt: number;
  /** TV you're watching: the episode you're on. */
  progress?: { season: number; episode: number };
  /** Your own rating, 1–5. */
  stars?: number;
  /** Seasons looked at (overview, episode names), kept so the card works offline. */
  seasonInfo?: Record<number, SeasonInfo>;
}

export interface PopcornData {
  /** Two-letter region for where things stream. */
  region?: string;
  titles?: SavedTitle[];
  tab?: ListKey;
  /** The title open in the card (or its full screen). */
  viewing?: TitleHit | null;
}

export const DEFAULT_REGION = 'AU';
/** A saved title's details are fetched again after this (new episodes, ratings). */
const STALE_MS = 24 * 3600_000;
const SEARCH_DELAY_MS = 350;
/** Episodes listed in the card; full screen lists them all. */
const PREVIEW_EPISODES = 3;

const typeLabel = (t: TitleHit) => (t.anime ? 'Anime' : t.type === 'movie' ? 'Movie' : 'TV');

function runtimeLabel(t: TitleDetails): string | null {
  if (t.type === 'tv') {
    const eps = t.seasons.reduce((a, b) => a + b, 0);
    if (!t.seasons.length) return null;
    return `${t.seasons.length} season${t.seasons.length === 1 ? '' : 's'}${eps ? `${GAP}${eps} eps` : ''}`;
  }
  if (!t.runtime) return null;
  const h = Math.floor(t.runtime / 60);
  return h ? `${h}h ${t.runtime % 60}m` : `${t.runtime}m`;
}

function airLabel(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** What you're most likely to want up front: something you're watching, else the newest on the watchlist, else the last watched. */
function featured(titles: SavedTitle[]): SavedTitle | null {
  const newest = (list: ListKey) => titles.filter((t) => t.list === list).sort((a, b) => b.touchedAt - a.touchedAt)[0];
  return newest('watching') ?? newest('watchlist') ?? newest('watched') ?? null;
}

/** An episode's name and overview, if its season has been looked at. */
function episodeOf(t: { seasonInfo?: Record<number, SeasonInfo> }, season: number, episode: number): EpisodeInfo | null {
  return t.seasonInfo?.[season]?.episodes.find((e) => e.episode === episode) ?? null;
}

/** The episode after the one you're on; null when you're on the last one out. */
export function nextOf(t: SavedTitle): { season: number; episode: number } | null {
  if (!t.progress) return null;
  const next = stepEpisode(t, 1);
  const count = t.seasons[next.season - 1] ?? 0;
  return next.episode <= count && (next.season !== t.progress.season || next.episode !== t.progress.episode) ? next : null;
}

/** "On S2 E5 · The Name", or when the next episode is due. */
function episodeLine(t: SavedTitle): string | null {
  if (t.type !== 'tv') return null;
  if (t.list === 'watching' && t.progress) {
    const name = episodeOf(t, t.progress.season, t.progress.episode)?.name;
    return `On S${t.progress.season} E${t.progress.episode}${name ? `${GAP}${name}` : ''}`;
  }
  return t.nextEpisode ? `New ep ${airLabel(t.nextEpisode.airDate)}` : null;
}

/** Seasons a title you're watching needs on hand (the one you're on, and the next episode's) that aren't yet. */
function seasonsNeeded(t: SavedTitle): number[] {
  if (t.type !== 'tv' || t.list !== 'watching' || !t.progress) return [];
  const want = new Set([t.progress.season]);
  const next = nextOf(t);
  if (next) want.add(next.season);
  return [...want].filter((s) => seasonShort(t, t.seasonInfo?.[s], s));
}

/** Not looked at yet, or kept from before more episodes were listed (a show still airing). */
function seasonShort(t: Pick<TitleDetails, 'seasons'>, info: SeasonInfo | null | undefined, season: number): boolean {
  return !info || info.episodes.length < (t.seasons[season - 1] ?? 0);
}

/** Fetches seasons; whatever arrives is returned (a failed one is just left out). */
async function loadSeasons(apiKey: string, id: number, seasons: number[]): Promise<Record<number, SeasonInfo>> {
  const got = await Promise.allSettled(seasons.map((s) => fetchSeason(apiKey, id, s)));
  const out: Record<number, SeasonInfo> = {};
  got.forEach((r) => {
    if (r.status === 'fulfilled') out[r.value.season] = r.value;
  });
  return out;
}

/** One episode on (or back), across seasons. */
export function stepEpisode(t: SavedTitle, delta: 1 | -1): { season: number; episode: number } {
  const at = t.progress ?? { season: 1, episode: 1 };
  let { season, episode } = at;
  episode += delta;
  const inSeason = (s: number) => t.seasons[s - 1] ?? 0;
  // Only from inside the season: a show numbered straight through (season 1, episode 1100) just counts on.
  if (delta > 0 && at.episode <= inSeason(season) && episode > inSeason(season) && season < t.seasons.length) {
    season += 1;
    episode = 1;
  }
  if (delta < 0 && episode < 1) {
    if (season > 1) {
      season -= 1;
      episode = Math.max(1, inSeason(season));
    } else episode = 1;
  }
  return { season, episode };
}

/** A title put on `list` - added, or moved keeping what you'd recorded (progress, stars). */
export function onList(details: TitleDetails, saved: SavedTitle | null, list: ListKey, now: number): SavedTitle {
  return {
    ...details,
    list,
    addedAt: saved?.addedAt ?? now,
    fetchedAt: saved?.fetchedAt ?? now,
    touchedAt: now,
    progress: saved?.progress ?? (details.type === 'tv' && list === 'watching' ? { season: 1, episode: 1 } : undefined),
    stars: saved?.stars,
    seasonInfo: saved?.seasonInfo,
  };
}

// ------------------------------------------------------------------ body

/**
 * Popcorn: movies, TV and anime from TMDB. Look anything up for its poster,
 * synopsis, genres, rating and where it streams; keep a watchlist, what
 * you're watching (with episode progress) and what you've watched. Full
 * screen, it's a poster wall.
 */
function PopcornBody({ card, expanded, fullscreen, header, update, openFullscreen }: WidgetBodyProps) {
  const data = card.data as PopcornData;
  // Shared with every card: Settings → Cards & data → Connections.
  const apiKey = useServiceKey('tmdb');
  const titles = data.titles ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const open = expanded || fullscreen;
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<TitleHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /**
   * The title being looked at (a search hit or one of yours) - kept with the
   * card, so opening it full screen (all the episodes) lands on the same one.
   */
  const showing = data.viewing ?? null;
  const setShowing = (hit: TitleHit | null) => {
    if (hit || data.viewing) update({ viewing: hit });
  };
  const tab = data.tab ?? 'watching';

  const titlesRef = useRef(titles);
  useEffect(() => {
    titlesRef.current = titles;
  });
  const save = (next: SavedTitle[]) => update({ titles: next });

  useEffect(() => {
    const q = query.trim();
    if (!apiKey || q.length < 2) {
      setHits(null);
      // A search cut short by clearing the box never gets to do these itself.
      setSearching(false);
      setError(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setSearching(true);
      searchTitles(apiKey, q)
        .then((found) => {
          if (!cancelled) {
            setHits(found);
            setError(null);
          }
        })
        .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : 'TMDB didn’t answer'))
        .finally(() => !cancelled && setSearching(false));
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, apiKey]);

  // What you're watching: its episode names on hand, so the card can say what's next.
  const top = featured(titles);
  const topKey = top?.key;
  const needed = top ? seasonsNeeded(top).join(',') : '';
  const updateRef = useRef(update);
  useEffect(() => {
    updateRef.current = update;
  });
  useEffect(() => {
    const title = titlesRef.current.find((t) => t.key === topKey);
    if (!apiKey || !title || !needed) return;
    let cancelled = false;
    void loadSeasons(apiKey, title.id, needed.split(',').map(Number)).then((got) => {
      if (cancelled || Object.keys(got).length === 0) return;
      updateRef.current({ titles: titlesRef.current.map((t) => (t.key === topKey ? { ...t, seasonInfo: { ...t.seasonInfo, ...got } } : t)) });
    });
    return () => {
      cancelled = true;
    };
  }, [apiKey, topKey, needed]);

  if (!apiKey) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Add your TMDB key in Settings → Cards & data → Connections (free at themoviedb.org → Settings → API), then look up anything you’re watching.
        </Text>
      </View>
    );
  }

  if (!open) {
    return (
      <View style={styles.gap}>
        {header}
        {top ? (
          <FeatureRow title={top} />
        ) : (
          <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            Nothing here yet. Open the card and search for a movie, show or anime.
          </Text>
        )}
        <Counts titles={titles} />
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      {header}
      <Surface material="inset" radius={17} style={styles.search}>
        <Search size={15} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            setShowing(null);
          }}
          placeholder="Movie, show or anime"
          placeholderTextColor={colors.textFaint}
          autoCorrect={false}
          returnKeyType="search"
          style={[styles.searchInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
        {searching ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
        {query ? (
          <Pressable
            hitSlop={8}
            onPress={() => {
              setQuery('');
              setShowing(null);
            }}
          >
            <X size={15} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </Surface>
      {error ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}

      {showing ? (
        <DetailView
          hit={showing}
          saved={titles.find((t) => t.key === showing.key) ?? null}
          apiKey={apiKey}
          region={data.region || DEFAULT_REGION}
          fullscreen={fullscreen}
          openFullscreen={fullscreen ? undefined : openFullscreen}
          onBack={() => setShowing(null)}
          onSave={(title) => {
            const others = titlesRef.current.filter((t) => t.key !== title.key);
            save([title, ...others]);
          }}
          onRemove={(key) => {
            save(titlesRef.current.filter((t) => t.key !== key));
            setShowing(null);
          }}
        />
      ) : hits ? (
        hits.length === 0 ? (
          <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>No luck - try another spelling.</Text>
        ) : (
          hits.slice(0, fullscreen ? 20 : 8).map((hit) => (
            <HitRow key={hit.key} hit={hit} saved={titles.find((t) => t.key === hit.key)?.list ?? null} onPress={() => setShowing(hit)} />
          ))
        )
      ) : (
        <>
          <View style={styles.tabs}>
            {LISTS.map((list) => {
              const count = titles.filter((t) => t.list === list.key).length;
              const on = tab === list.key;
              return (
                <SmallButton key={list.key} selected={on} onPress={() => update({ tab: list.key })}>
                  <View style={styles.buttonRow}>
                    <list.Icon size={14} color={on ? colors.accentInk : colors.textMuted} />
                    <Text style={[styles.tabText, { color: on ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                      {list.label}
                      {count ? ` ${count}` : ''}
                    </Text>
                  </View>
                </SmallButton>
              );
            })}
          </View>
          <PosterGrid titles={titles.filter((t) => t.list === tab).sort((a, b) => b.touchedAt - a.touchedAt)} columns={fullscreen ? 4 : 3} onPress={setShowing} emptyText={LISTS.find((l) => l.key === tab)!.empty} />
        </>
      )}
    </View>
  );
}

function Poster({ path, width, radius = 10 }: { path: string | null; width: number | `${number}%`; radius?: number }) {
  const colors = useColors();
  const uri = imageUrl(path, 'w342');
  return (
    <Surface material="inset" radius={radius} style={[styles.poster, { width }]}>
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={150} />
      ) : (
        <Popcorn size={22} color={colors.textFaint} />
      )}
    </Surface>
  );
}

function FeatureRow({ title }: { title: SavedTitle }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const episodes = episodeLine(title);
  return (
    <View style={styles.feature}>
      <Poster path={title.poster} width={64} />
      <View style={styles.featureText}>
        <Text style={[styles.featureName, { color: colors.text, fontFamily: fonts.heavy }]} numberOfLines={2}>
          {title.name}
        </Text>
        <Text style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {[title.year, typeLabel(title), title.genres.slice(0, 2).join(', ')].filter(Boolean).join(GAP)}
        </Text>
        <Rating value={title.rating} />
        {title.list === 'watching' && title.type === 'tv' && title.progress ? (
          <WatchingLines title={title} overviewLines={2} />
        ) : episodes ? (
          <Text style={[styles.meta, { color: colors.accentText, fontFamily: fonts.semibold }]} numberOfLines={1}>
            {episodes}
          </Text>
        ) : (
          <Text style={[styles.synopsis, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={2}>
            {title.overview}
          </Text>
        )}
      </View>
    </View>
  );
}

/**
 * Type the season and episode you're on - for a show too long to tap through (One Piece), or one numbered straight through
 * (season 1, episode 1100). Any whole number from 1 is accepted; nothing is checked against TMDB's season lengths.
 */
function EpisodeJump({ progress, onSet }: { progress: { season: number; episode: number }; onSet: (progress: { season: number; episode: number }) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [season, setSeason] = useState(String(progress.season));
  const [episode, setEpisode] = useState(String(progress.episode));
  const s = Number.parseInt(season, 10);
  const e = Number.parseInt(episode, 10);
  const valid = Number.isInteger(s) && Number.isInteger(e) && s >= 1 && e >= 1 && s <= 9999 && e <= 99999;
  const changed = valid && (s !== progress.season || e !== progress.episode);
  const field = (label: string, value: string, set: (v: string) => void) => (
    <View style={styles.jumpField}>
      <Text style={[styles.jumpLabel, { color: colors.textFaint, fontFamily: fonts.bold }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={(text) => set(text.replace(/[^0-9]/g, ''))}
        keyboardType="number-pad"
        selectTextOnFocus
        maxLength={5}
        onSubmitEditing={() => valid && onSet({ season: s, episode: e })}
        returnKeyType="done"
        placeholderTextColor={colors.textFaint}
        style={[styles.jumpInput, { color: colors.text, fontFamily: fonts.semibold, borderColor: colors.border }]}
      />
    </View>
  );
  return (
    <SettingRow label="Go to">
      {field('S', season, setSeason)}
      {field('E', episode, setEpisode)}
      <SmallButton selected={changed} disabled={!changed} onPress={() => onSet({ season: s, episode: e })}>
        <Text style={[styles.tabText, { color: changed ? colors.accentInk : colors.textFaint, fontFamily: fonts.medium }]}>Set</Text>
      </SmallButton>
    </SettingRow>
  );
}

/**
 * A show you're watching: the episode you're on, then the next one with its
 * overview - or that you're caught up (and when the next one airs).
 */
function WatchingLines({ title, overviewLines }: { title: SavedTitle; overviewLines?: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const next = nextOf(title);
  const nextInfo = next ? episodeOf(title, next.season, next.episode) : null;
  return (
    <View style={styles.watching}>
      <Text style={[styles.meta, { color: colors.accentText, fontFamily: fonts.semibold }]} numberOfLines={1}>
        {episodeLine(title)}
      </Text>
      {next ? (
        <>
          <Text style={[styles.meta, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
            {`Next: S${next.season} E${next.episode}${nextInfo ? `${GAP}${nextInfo.name}` : ''}`}
          </Text>
          {nextInfo?.overview ? (
            <Text style={[styles.synopsis, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={overviewLines}>
              {nextInfo.overview}
            </Text>
          ) : null}
        </>
      ) : (
        <Text style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {title.nextEpisode ? `Caught up. S${title.nextEpisode.season} E${title.nextEpisode.episode} out ${airLabel(title.nextEpisode.airDate)}` : 'Caught up'}
        </Text>
      )}
    </View>
  );
}

function Counts({ titles }: { titles: SavedTitle[] }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (!titles.length) return null;
  const text = LISTS.map((l) => `${l.label} ${titles.filter((t) => t.list === l.key).length}`).join(GAP);
  return <Text style={[styles.counts, { color: colors.textFaint, fontFamily: fonts.medium }]}>{text}</Text>;
}

function Rating({ value, votes }: { value: number; votes?: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (!value) return null;
  return (
    <View style={styles.rating}>
      <Star size={12} color={colors.accent} fill={colors.accent} />
      <Text style={[styles.meta, { color: colors.text, fontFamily: fonts.bold }]}>{value.toFixed(1)}</Text>
      {votes ? <Text style={[styles.meta, { color: colors.textFaint, fontFamily: fonts.medium }]}>{`(${votes.toLocaleString()})`}</Text> : null}
    </View>
  );
}

function HitRow({ hit, saved, onPress }: { hit: TitleHit; saved: ListKey | null; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.hit, pressed && { opacity: 0.7 }]}>
      <Poster path={hit.poster} width={42} radius={7} />
      <View style={styles.featureText}>
        <Text style={[styles.hitName, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
          {hit.name}
        </Text>
        <Text style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {[hit.year, typeLabel(hit), hit.rating ? `★ ${hit.rating.toFixed(1)}` : null, saved ? `on ${LISTS.find((l) => l.key === saved)!.label}` : null]
            .filter(Boolean)
            .join(GAP)}
        </Text>
      </View>
    </Pressable>
  );
}

function PosterGrid({ titles, columns, onPress, emptyText }: { titles: SavedTitle[]; columns: number; onPress: (t: TitleHit) => void; emptyText: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (!titles.length) {
    return (
      <View style={styles.empty}>
        <Popcorn size={26} color={colors.textFaint} />
        <Text style={[styles.note, styles.center, { color: colors.textMuted, fontFamily: fonts.regular }]}>{emptyText}</Text>
      </View>
    );
  }
  const width = `${Math.floor(1000 / columns) / 10 - 2}%` as `${number}%`;
  return (
    <View style={styles.grid}>
      {titles.map((t) => (
        <Pressable key={t.key} onPress={() => onPress(t)} style={({ pressed }) => [{ width }, pressed && { opacity: 0.7 }]}>
          <Poster path={t.poster} width="100%" />
          <Text style={[styles.gridName, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
            {t.name}
          </Text>
          <Text style={[styles.gridSub, { color: t.list === 'watching' && t.progress ? colors.accentText : colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
            {t.list === 'watching' && t.progress ? `S${t.progress.season} E${t.progress.episode}` : t.stars ? '★'.repeat(t.stars) : [t.year, typeLabel(t)].filter(Boolean).join(GAP)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function DetailView({
  hit,
  saved,
  apiKey,
  region,
  fullscreen,
  openFullscreen,
  onBack,
  onSave,
  onRemove,
}: {
  hit: TitleHit;
  saved: SavedTitle | null;
  apiKey: string;
  region: string;
  fullscreen: boolean;
  /** Open the card full screen (on this title) - for the whole episode list. */
  openFullscreen?: () => void;
  onBack: () => void;
  onSave: (title: SavedTitle) => void;
  onRemove: (key: string) => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [details, setDetails] = useState<TitleDetails | null>(saved);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const savedRef = useRef(saved);
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    savedRef.current = saved;
    onSaveRef.current = onSave;
  });

  // Fetch in full (a search hit), or refresh one of yours that's gone stale.
  useEffect(() => {
    const current = savedRef.current;
    // Saved before cast was kept: fetch once more for it.
    if (current && current.cast && Date.now() - current.fetchedAt < STALE_MS) return;
    let cancelled = false;
    fetchDetails(apiKey, hit.type, hit.id, region)
      .then((fresh) => {
        if (cancelled) return;
        setDetails(fresh);
        const mine = savedRef.current;
        if (mine) onSaveRef.current({ ...mine, ...fresh, fetchedAt: Date.now() });
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : 'TMDB didn’t answer'));
    return () => {
      cancelled = true;
    };
  }, [apiKey, hit.type, hit.id, region]);

  const shown: TitleHit & Partial<TitleDetails> = details ?? hit;

  // --- seasons: the one you're on when watching, else season 1 ---
  const [picked, setPicked] = useState(saved?.progress?.season ?? 1);
  // Full screen, any season (the picker); in the card, just the one you're on.
  const seasonShown = fullscreen ? picked : (saved?.progress?.season ?? 1);
  /** Seasons of a title that isn't saved (nowhere else to keep them). */
  const [localSeasons, setLocalSeasons] = useState<Record<number, SeasonInfo>>({});
  const seasonCount = details?.type === 'tv' ? details.seasons.length : 0;
  const seasonOf = (n: number) => saved?.seasonInfo?.[n] ?? localSeasons[n] ?? null;
  const wanted = seasonCount
    ? [...new Set([seasonShown, ...(saved ? seasonsNeeded(saved) : [])])].filter((n) => details && seasonShort(details, seasonOf(n), n)).join(',')
    : '';
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    void loadSeasons(apiKey, hit.id, wanted.split(',').map(Number)).then((got) => {
      if (cancelled || Object.keys(got).length === 0) return;
      const mine = savedRef.current;
      if (mine) onSaveRef.current({ ...mine, seasonInfo: { ...mine.seasonInfo, ...got } });
      else setLocalSeasons((prev) => ({ ...prev, ...got }));
    });
    return () => {
      cancelled = true;
    };
  }, [apiKey, hit.id, wanted]);
  const season = seasonOf(seasonShown);
  const watching = saved?.list === 'watching' && saved.type === 'tv' ? saved : null;
  // Every episode only full screen; in the card, the few from the one you're on (else the first few).
  const allEpisodes = season?.episodes ?? [];
  const onIndex = watching?.progress?.season === seasonShown ? allEpisodes.findIndex((e) => e.episode === watching.progress?.episode) : -1;
  const from = Math.max(0, Math.min(Math.max(onIndex, 0), allEpisodes.length - PREVIEW_EPISODES));
  const episodes = fullscreen ? allEpisodes : allEpisodes.slice(from, from + PREVIEW_EPISODES);

  /** "I'm on this one": marks it (putting the show on Watching if it wasn't). */
  const markOn = (episode: number, now: number) => {
    if (!details) return;
    haptics.step();
    const base = saved?.list === 'watching' ? saved : onList(details, saved, 'watching', now);
    const local = localSeasons[seasonShown];
    onSave({
      ...base,
      progress: { season: seasonShown, episode },
      touchedAt: now,
      seasonInfo: { ...base.seasonInfo, ...(local ? { [seasonShown]: local } : {}) },
    });
  };
  /** Jump straight to a season and episode you type (a long show can't be tapped through one episode at a time). */
  const jumpTo = (progress: { season: number; episode: number }) => {
    if (!watching) return;
    haptics.success();
    onSave({ ...watching, progress, touchedAt: Date.now() });
    setPicked(progress.season);
  };
  const step = (delta: 1 | -1, now: number) => {
    if (!watching) return;
    haptics.step();
    const progress = stepEpisode(watching, delta);
    onSave({ ...watching, progress, touchedAt: now });
    setPicked(progress.season);
  };

  const runtime = details ? runtimeLabel(details) : null;
  const backdrop = imageUrl(shown.backdrop ?? null, 'w780');

  return (
    <View style={styles.gap}>
      <Pressable onPress={onBack} hitSlop={8} style={styles.back}>
        <ChevronLeft size={16} color={colors.textMuted} />
        <Text style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.medium }]}>Back</Text>
      </Pressable>
      {fullscreen && backdrop ? (
        <View style={styles.backdrop}>
          <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={200} />
        </View>
      ) : null}
      <View style={styles.feature}>
        <Poster path={shown.poster} width={fullscreen ? 130 : 96} />
        <View style={styles.featureText}>
          <Text style={[styles.detailName, { color: colors.text, fontFamily: fonts.heavy }]}>{shown.name}</Text>
          {shown.tagline ? <Text style={[styles.tagline, { color: colors.textMuted, fontFamily: fonts.regular }]}>{shown.tagline}</Text> : null}
          <Text style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.medium }]}>
            {[shown.year, typeLabel(shown), runtime].filter(Boolean).join(GAP)}
          </Text>
          <Rating value={shown.rating} votes={shown.votes} />
          {shown.status ? <Text style={[styles.meta, { color: colors.textFaint, fontFamily: fonts.medium }]}>{shown.status}</Text> : null}
          {shown.nextEpisode ? (
            <Text style={[styles.meta, { color: colors.accentText, fontFamily: fonts.semibold }]}>
              {`S${shown.nextEpisode.season} E${shown.nextEpisode.episode} out ${airLabel(shown.nextEpisode.airDate)}`}
            </Text>
          ) : null}
        </View>
      </View>

      {shown.genres?.length ? (
        <View style={styles.genres}>
          {shown.genres.map((g) => (
            <Surface key={g} material="inset" radius={10} style={styles.genre}>
              <Text style={[styles.genreText, { color: colors.text, fontFamily: fonts.medium }]}>{g}</Text>
            </Surface>
          ))}
        </View>
      ) : null}

      {shown.overview ? (
        <Pressable onPress={() => setMore(!more)}>
          <Text style={[styles.synopsis, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={more || fullscreen ? undefined : 5}>
            {shown.overview}
          </Text>
        </Pressable>
      ) : null}

      {shown.providers?.length ? (
        <Text style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.medium }]}>{`Stream on ${shown.providers.join(', ')}`}</Text>
      ) : null}

      {error ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}
      {!details && !error ? <ActivityIndicator size="small" color={colors.textMuted} style={styles.loading} /> : null}

      {details ? (
        <View style={styles.tabs}>
          {LISTS.map((list) => {
            const on = saved?.list === list.key;
            return (
              <SmallButton
                key={list.key}
                selected={on}
                onPress={() => {
                  haptics.step();
                  onSave(onList(details, saved, list.key, Date.now()));
                }}
              >
                <View style={styles.buttonRow}>
                  <list.Icon size={14} color={on ? colors.accentInk : colors.textMuted} />
                  <Text style={[styles.tabText, { color: on ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{list.label}</Text>
                </View>
              </SmallButton>
            );
          })}
          {saved ? (
            <SmallButton onPress={() => onRemove(saved.key)}>
              <Trash2 size={15} color={colors.textMuted} />
            </SmallButton>
          ) : null}
        </View>
      ) : null}

      {watching ? (
        <>
          <SettingRow label={`On S${watching.progress?.season ?? 1} E${watching.progress?.episode ?? 1}`}>
            <SmallButton onPress={() => step(-1, Date.now())}>
              <Minus size={16} color={colors.text} />
            </SmallButton>
            <SmallButton onPress={() => step(1, Date.now())}>
              <Plus size={16} color={colors.text} />
            </SmallButton>
          </SettingRow>
          {/* Keyed so the boxes follow the episode when + / - move it. */}
          <EpisodeJump key={`${watching.progress?.season ?? 1}:${watching.progress?.episode ?? 1}`} progress={watching.progress ?? { season: 1, episode: 1 }} onSet={jumpTo} />
          <WatchingLines title={watching} overviewLines={fullscreen ? undefined : 4} />
        </>
      ) : null}

      {shown.cast?.length ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textFaint, fontFamily: fonts.bold }]}>CAST</Text>
          <ChipScroll contentContainerStyle={styles.castRow}>
            {shown.cast.map((person) => (
              <CastCard key={`${person.name}-${person.character}`} name={person.name} role={person.character} photo={person.photo} />
            ))}
          </ChipScroll>
        </View>
      ) : null}

      {seasonCount > 0 ? (
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textFaint, fontFamily: fonts.bold }]}>
            {fullscreen ? 'SEASONS' : `SEASON ${seasonShown}`}
          </Text>
          {/* Every season to pick from - full screen only; the card sticks to the one you're on. */}
          {fullscreen ? (
            <ChipScroll contentContainerStyle={styles.seasonChips}>
              {Array.from({ length: seasonCount }, (_, i) => i + 1).map((n) => {
                const on = n === seasonShown;
                return (
                  <SmallButton key={n} selected={on} onPress={() => setPicked(n)}>
                    <Text style={[styles.tabText, { color: on ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{`S${n}`}</Text>
                  </SmallButton>
                );
              })}
            </ChipScroll>
          ) : null}
          {season ? (
            <>
              <Text style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                {[season.name, season.airDate.slice(0, 4), `${season.episodes.length} episodes`].filter(Boolean).join(GAP)}
              </Text>
              {season.overview ? (
                <Text style={[styles.synopsis, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={fullscreen ? undefined : 3}>
                  {season.overview}
                </Text>
              ) : null}
              {episodes.map((ep) => (
                <EpisodeRow
                  key={ep.episode}
                  ep={ep}
                  current={watching?.progress?.season === seasonShown && watching.progress.episode === ep.episode}
                  detailed={fullscreen}
                  onPress={() => markOn(ep.episode, Date.now())}
                />
              ))}
              {!fullscreen && (allEpisodes.length > episodes.length || seasonCount > 1) && openFullscreen ? (
                <Pressable onPress={openFullscreen} hitSlop={6} style={({ pressed }) => [styles.allEpisodes, { borderTopColor: colors.border }, pressed && { opacity: 0.6 }]}>
                  <Text style={[styles.meta, { color: colors.accentText, fontFamily: fonts.semibold }]}>
                    {seasonCount > 1 ? `All ${seasonCount} seasons and every episode in full screen` : `All ${allEpisodes.length} episodes in full screen`}
                  </Text>
                </Pressable>
              ) : null}
              <Text style={[styles.hintSmall, { color: colors.textFaint, fontFamily: fonts.regular }]}>Tap the episode you’re on.</Text>
            </>
          ) : (
            <ActivityIndicator size="small" color={colors.textMuted} style={styles.loading} />
          )}
        </View>
      ) : null}

      {saved?.list === 'watched' ? (
        <SettingRow label="Your rating">
          <View style={styles.stars}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                hitSlop={4}
                onPress={() => {
                  haptics.step();
                  onSave({ ...saved, stars: saved.stars === n ? undefined : n });
                }}
              >
                <Star size={22} color={colors.accent} fill={(saved.stars ?? 0) >= n ? colors.accent : 'transparent'} />
              </Pressable>
            ))}
          </View>
        </SettingRow>
      ) : null}
    </View>
  );
}

/**
 * An episode in a season's list. In the card, one line (number, name, air
 * date). Full screen, the episode in full: its still, air date, runtime,
 * rating and overview. Tap to say it's the one you're on.
 */
function EpisodeRow({ ep, current, detailed, onPress }: { ep: EpisodeInfo; current: boolean; detailed: boolean; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const onPill = current ? (
    <Surface material="accent" radius={6} style={styles.onPill}>
      <Text style={[styles.onText, { color: colors.accentInk, fontFamily: fonts.heavy }]}>ON</Text>
    </Surface>
  ) : null;
  const nameStyle = [styles.episodeName, { color: current ? colors.accentText : colors.text, fontFamily: current ? fonts.bold : fonts.medium }];

  if (!detailed) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.episode, { borderTopColor: colors.border }, pressed && { opacity: 0.6 }]}>
        <Text style={[styles.episodeNumber, { color: current ? colors.accentText : colors.textFaint, fontFamily: fonts.bold }]}>{`E${ep.episode}`}</Text>
        <Text style={nameStyle} numberOfLines={1}>
          {ep.name}
        </Text>
        {onPill ??
          (ep.airDate ? <Text style={[styles.meta, { color: colors.textFaint, fontFamily: fonts.medium }]}>{airLabel(ep.airDate)}</Text> : null)}
      </Pressable>
    );
  }

  const still = imageUrl(ep.still, 'w300');
  const facts = [ep.airDate ? airLabel(ep.airDate) : null, ep.runtime ? `${ep.runtime}m` : null, ep.rating ? `★ ${ep.rating.toFixed(1)}` : null]
    .filter(Boolean)
    .join(GAP);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.episodeFull, { borderTopColor: colors.border }, pressed && { opacity: 0.6 }]}>
      <Surface material="inset" radius={8} style={styles.still}>
        {still ? <Image source={{ uri: still }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={150} /> : null}
        {/* Over the still: white, whatever the theme. */}
        <Text style={[styles.stillNumber, { fontFamily: fonts.heavy }]}>{`E${ep.episode}`}</Text>
      </Surface>
      <View style={styles.episodeText}>
        <View style={styles.episodeTop}>
          <Text style={nameStyle} numberOfLines={2}>
            {ep.name}
          </Text>
          {onPill}
        </View>
        {facts ? <Text style={[styles.meta, { color: colors.textFaint, fontFamily: fonts.medium }]}>{facts}</Text> : null}
        {ep.overview ? <Text style={[styles.synopsis, { color: colors.textMuted, fontFamily: fonts.regular }]}>{ep.overview}</Text> : null}
      </View>
    </Pressable>
  );
}

/** One of the cast: their photo (or initials), name and who they play. */
function CastCard({ name, role, photo }: { name: string; role: string; photo: string | null }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const uri = imageUrl(photo, 'w185');
  const initials = name
    .split(' ')
    .map((word) => word[0] ?? '')
    .slice(0, 2)
    .join('');
  return (
    <View style={styles.person}>
      <Surface material="inset" radius={30} style={styles.photo}>
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={150} />
        ) : (
          <Text style={[styles.initials, { color: colors.textMuted, fontFamily: fonts.bold }]}>{initials}</Text>
        )}
      </Surface>
      <Text style={[styles.personName, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={2}>
        {name}
      </Text>
      {role ? (
        <Text style={[styles.personRole, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={2}>
          {role}
        </Text>
      ) : null}
    </View>
  );
}

// ------------------------------------------------------------------ settings / pinned

function PopcornSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as PopcornData;
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <>
      <ConnectionsRow services={['tmdb']} />
      <TextSetting
        label="Streaming region"
        value={data.region ?? ''}
        placeholder={DEFAULT_REGION}
        onSave={(region) => update({ region: region.toUpperCase().slice(0, 2) || undefined })}
        width={70}
      />
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Free from themoviedb.org → Settings → API. Either the API read access token or the API key works.
      </Text>
      <Pressable onPress={() => void Linking.openURL(TMDB_URL)} style={styles.credit}>
        <Image source={{ uri: TMDB_LOGO }} style={styles.logo} contentFit="contain" />
        <Text style={[styles.hint, styles.creditText, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          {`${TMDB_NOTICE} Where-to-stream data from JustWatch.`}
        </Text>
      </Pressable>
    </>
  );
}

/** Pinned to Tiles: what you're watching (or up next), slim. */
function PopcornPinned({ card }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const data = card.data as PopcornData;
  const colors = useColors();
  const fonts = useFontFamily();
  const slim = useUiStore((state) => state.slimPinned);
  const top = featured(data.titles ?? []);
  if (!top) return null;
  const line = episodeLine(top) ?? [top.year, typeLabel(top), top.rating ? `★ ${top.rating.toFixed(1)}` : null].filter(Boolean).join(GAP);
  if (slim) {
    // Slim: a tiny poster and one line.
    return (
      <Surface radius={14} style={[styles.pinned, styles.pinnedSlim]}>
        <Poster path={top.poster} width={20} radius={4} />
        <Text style={[styles.featureText, styles.meta, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{`${top.name}  `}</Text>
          {line}
        </Text>
      </Surface>
    );
  }
  return (
    <Surface radius={18} style={styles.pinned}>
      <Poster path={top.poster} width={30} radius={5} />
      <View style={styles.featureText}>
        <Text style={[styles.hitName, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
          {top.name}
        </Text>
        <Text style={[styles.meta, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {line}
        </Text>
      </View>
      <Text style={[styles.meta, { color: colors.textFaint, fontFamily: fonts.medium }]}>{LISTS.find((l) => l.key === top.list)!.label}</Text>
    </Surface>
  );
}

export const popcornWidget: WidgetDefinition = {
  type: 'popcorn',
  name: 'Popcorn',
  Icon: Popcorn,
  title: () => 'Popcorn',
  Body: PopcornBody,
  Settings: PopcornSettings,
  Pinned: PopcornPinned,
  summary: (card: RootCard) => {
    const top = featured((card.data as PopcornData).titles ?? []);
    if (!top) return 'Movies, shows and anime';
    const line = episodeLine(top);
    return line ? `${top.name}${GAP}${line}` : `${top.name}${GAP}${LISTS.find((l) => l.key === top.list)!.label}`;
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
  },
  center: {
    textAlign: 'center',
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    paddingVertical: 4,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 14,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  poster: {
    aspectRatio: 2 / 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  feature: {
    flexDirection: 'row',
    gap: 12,
  },
  featureText: {
    flex: 1,
    gap: 3,
  },
  featureName: {
    fontSize: 17,
  },
  detailName: {
    fontSize: 20,
  },
  tagline: {
    fontSize: 13,
    fontStyle: 'italic',
  },
  meta: {
    fontSize: 12,
  },
  synopsis: {
    fontSize: 13,
    lineHeight: 19,
  },
  counts: {
    fontSize: 12,
  },
  watching: {
    gap: 2,
  },
  rating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  hitName: {
    fontSize: 14,
  },
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  jumpField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  jumpLabel: {
    fontSize: 11,
    letterSpacing: 0.8,
  },
  jumpInput: {
    minWidth: 56,
    height: 36,
    paddingHorizontal: 10,
    paddingVertical: 0,
    borderWidth: 1,
    borderRadius: 12,
    textAlign: 'center',
    fontSize: 15,
  },
  tabText: {
    fontSize: 13,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: '3%',
    rowGap: 12,
  },
  gridName: {
    fontSize: 12,
    marginTop: 5,
  },
  gridSub: {
    fontSize: 11,
  },
  empty: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
  },
  backdrop: {
    height: 170,
    borderRadius: 14,
    overflow: 'hidden',
  },
  genres: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  genre: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  genreText: {
    fontSize: 12,
  },
  loading: {
    alignSelf: 'flex-start',
  },
  stars: {
    flexDirection: 'row',
    gap: 6,
  },
  section: {
    gap: 8,
    paddingTop: 4,
  },
  sectionTitle: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  castRow: {
    gap: 12,
  },
  person: {
    width: 70,
    alignItems: 'center',
    gap: 3,
  },
  photo: {
    width: 60,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  initials: {
    fontSize: 16,
  },
  personName: {
    fontSize: 11,
    textAlign: 'center',
  },
  personRole: {
    fontSize: 10,
    textAlign: 'center',
  },
  seasonChips: {
    gap: 6,
  },
  episode: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  episodeNumber: {
    fontSize: 12,
    width: 30,
  },
  episodeName: {
    flex: 1,
    fontSize: 13,
  },
  onPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  onText: {
    fontSize: 10,
    letterSpacing: 0.5,
  },
  hintSmall: {
    fontSize: 11,
  },
  allEpisodes: {
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  episodeFull: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  still: {
    width: 128,
    aspectRatio: 16 / 9,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  stillNumber: {
    color: '#FFFFFF',
    fontSize: 11,
    margin: 5,
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowRadius: 3,
  },
  episodeText: {
    flex: 1,
    gap: 3,
  },
  episodeTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  credit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 8,
  },
  logo: {
    width: 64,
    height: 14,
  },
  creditText: {
    flex: 1,
  },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginHorizontal: 4,
  },
  // Settings → Slim pinned cards.
  pinnedSlim: {
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
});
