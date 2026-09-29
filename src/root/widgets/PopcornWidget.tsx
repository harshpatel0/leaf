import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { Bookmark, Check, ChevronLeft, Eye, Minus, Plus, Popcorn, Search, Star, Trash2, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SettingRow, SmallButton, TextSetting } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import {
  fetchDetails,
  imageUrl,
  searchTitles,
  TMDB_LOGO,
  TMDB_NOTICE,
  TMDB_URL,
  type TitleDetails,
  type TitleHit,
} from '@/root/widgets/popcorn/tmdb';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

type ListKey = 'watching' | 'watchlist' | 'watched';

const LISTS: { key: ListKey; label: string; Icon: typeof Eye; empty: string }[] = [
  { key: 'watching', label: 'Watching', Icon: Eye, empty: 'Nothing on right now. Pick something off the watchlist and grab the popcorn.' },
  { key: 'watchlist', label: 'Watchlist', Icon: Bookmark, empty: 'The watchlist’s empty — search for something to save for later.' },
  { key: 'watched', label: 'Watched', Icon: Check, empty: 'Nothing watched yet. The popcorn’s getting cold.' },
];

/** A title in your library. */
interface SavedTitle extends TitleDetails {
  list: ListKey;
  addedAt: number;
  /** When it was last touched (moved list, next episode): the most recent comes first. */
  touchedAt: number;
  fetchedAt: number;
  /** TV you're watching: the next episode you're up to. */
  progress?: { season: number; episode: number };
  /** Your own rating, 1–5. */
  stars?: number;
}

interface PopcornData {
  /** TMDB key: the API read access token, or the v3 API key. */
  apiKey?: string;
  /** Two-letter region for where things stream. */
  region?: string;
  titles?: SavedTitle[];
  tab?: ListKey;
}

const DEFAULT_REGION = 'AU';
/** A saved title's details are fetched again after this (new episodes, ratings). */
const STALE_MS = 24 * 3600_000;
const SEARCH_DELAY_MS = 350;

const typeLabel = (t: TitleHit) => (t.anime ? 'Anime' : t.type === 'movie' ? 'Movie' : 'TV');

function runtimeLabel(t: TitleDetails): string | null {
  if (t.type === 'tv') {
    const eps = t.seasons.reduce((a, b) => a + b, 0);
    if (!t.seasons.length) return null;
    return `${t.seasons.length} season${t.seasons.length === 1 ? '' : 's'}${eps ? ` · ${eps} eps` : ''}`;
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

/** "S2 E5", and the next episode due if TMDB knows it. */
function episodeLine(t: SavedTitle): string | null {
  if (t.type !== 'tv') return null;
  const parts: string[] = [];
  if (t.list === 'watching' && t.progress) parts.push(`Up to S${t.progress.season} E${t.progress.episode}`);
  if (t.nextEpisode) parts.push(`New ep ${airLabel(t.nextEpisode.airDate)}`);
  return parts.length ? parts.join(' · ') : null;
}

/** One episode on (or back), across seasons. */
function stepEpisode(t: SavedTitle, delta: 1 | -1): { season: number; episode: number } {
  const at = t.progress ?? { season: 1, episode: 1 };
  let { season, episode } = at;
  episode += delta;
  const inSeason = (s: number) => t.seasons[s - 1] ?? 0;
  if (delta > 0 && inSeason(season) && episode > inSeason(season) && season < t.seasons.length) {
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

/** A title put on `list` — added, or moved keeping what you'd recorded (progress, stars). */
function onList(details: TitleDetails, saved: SavedTitle | null, list: ListKey, now: number): SavedTitle {
  return {
    ...details,
    list,
    addedAt: saved?.addedAt ?? now,
    fetchedAt: saved?.fetchedAt ?? now,
    touchedAt: now,
    progress: saved?.progress ?? (details.type === 'tv' && list === 'watching' ? { season: 1, episode: 1 } : undefined),
    stars: saved?.stars,
  };
}

// ------------------------------------------------------------------ body

/**
 * Popcorn: movies, TV and anime from TMDB. Look anything up for its poster,
 * synopsis, genres, rating and where it streams; keep a watchlist, what
 * you're watching (with episode progress) and what you've watched. Full
 * screen, it's a poster wall.
 */
function PopcornBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as PopcornData;
  const titles = data.titles ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const open = expanded || fullscreen;
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<TitleHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The title being looked at (a search hit or one of yours). */
  const [showing, setShowing] = useState<TitleHit | null>(null);
  const tab = data.tab ?? 'watching';

  const titlesRef = useRef(titles);
  useEffect(() => {
    titlesRef.current = titles;
  });
  const save = (next: SavedTitle[]) => update({ titles: next });

  useEffect(() => {
    const q = query.trim();
    if (!data.apiKey || q.length < 2) {
      setHits(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setSearching(true);
      searchTitles(data.apiKey!, q)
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
  }, [query, data.apiKey]);

  if (!data.apiKey) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Add your TMDB key in this card’s settings (free at themoviedb.org → Settings → API), then look up anything you’re watching.
        </Text>
      </View>
    );
  }

  const top = featured(titles);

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
          apiKey={data.apiKey}
          region={data.region || DEFAULT_REGION}
          fullscreen={fullscreen}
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
          <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>No luck — try another spelling.</Text>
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
          {[title.year, typeLabel(title), title.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ')}
        </Text>
        <Rating value={title.rating} />
        {episodes ? (
          <Text style={[styles.meta, { color: colors.accent, fontFamily: fonts.semibold }]} numberOfLines={1}>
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

function Counts({ titles }: { titles: SavedTitle[] }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (!titles.length) return null;
  const text = LISTS.map((l) => `${l.label} ${titles.filter((t) => t.list === l.key).length}`).join(' · ');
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
            .join(' · ')}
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
          <Text style={[styles.gridSub, { color: t.list === 'watching' && t.progress ? colors.accent : colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
            {t.list === 'watching' && t.progress ? `S${t.progress.season} E${t.progress.episode}` : t.stars ? '★'.repeat(t.stars) : [t.year, typeLabel(t)].filter(Boolean).join(' · ')}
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
  onBack,
  onSave,
  onRemove,
}: {
  hit: TitleHit;
  saved: SavedTitle | null;
  apiKey: string;
  region: string;
  fullscreen: boolean;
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
    if (current && Date.now() - current.fetchedAt < STALE_MS) return;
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
            {[shown.year, typeLabel(shown), runtime].filter(Boolean).join(' · ')}
          </Text>
          <Rating value={shown.rating} votes={shown.votes} />
          {shown.status ? <Text style={[styles.meta, { color: colors.textFaint, fontFamily: fonts.medium }]}>{shown.status}</Text> : null}
          {shown.nextEpisode ? (
            <Text style={[styles.meta, { color: colors.accent, fontFamily: fonts.semibold }]}>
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
                  haptics.tick();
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

      {saved?.list === 'watching' && saved.type === 'tv' ? (
        <SettingRow label={`Up to S${saved.progress?.season ?? 1} E${saved.progress?.episode ?? 1}`}>
          <SmallButton onPress={() => onSave({ ...saved, progress: stepEpisode(saved, -1), touchedAt: Date.now() })}>
            <Minus size={16} color={colors.text} />
          </SmallButton>
          <SmallButton
            onPress={() => {
              haptics.tick();
              onSave({ ...saved, progress: stepEpisode(saved, 1), touchedAt: Date.now() });
            }}
          >
            <Plus size={16} color={colors.text} />
          </SmallButton>
        </SettingRow>
      ) : null}

      {saved?.list === 'watched' ? (
        <SettingRow label="Your rating">
          <View style={styles.stars}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                hitSlop={4}
                onPress={() => {
                  haptics.tick();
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

// ------------------------------------------------------------------ settings / pinned

function PopcornSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as PopcornData;
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <>
      <TextSetting label="TMDB key" value={data.apiKey ?? ''} placeholder="Read access token or API key" onSave={(apiKey) => update({ apiKey: apiKey || undefined })} secret />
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
  const top = featured(data.titles ?? []);
  if (!top) return null;
  const line = episodeLine(top) ?? [top.year, typeLabel(top), top.rating ? `★ ${top.rating.toFixed(1)}` : null].filter(Boolean).join(' · ');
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
    return line ? `${top.name} · ${line}` : `${top.name} · ${LISTS.find((l) => l.key === top.list)!.label}`;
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
});
