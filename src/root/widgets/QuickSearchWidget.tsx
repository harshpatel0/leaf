import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { ChevronRight, Search } from 'lucide-react-native';
import { GoogleLogo, YoutubeLogo } from 'phosphor-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { useConnectionsStore, type ServiceId } from '@/data/connectionsStore';
import type { RootCard, WidgetType } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { ConnectionsRow, SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { searchYouTube, videoUrl, searchUrl as youtubeSearchUrl } from '@/root/widgets/youtube/api';
import { formatAgo } from '@/utils/formatTime';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

interface Recent {
  q: string;
  at: number;
}

/** A result shown in the card itself (only for engines with a key: YouTube). */
interface ResultItem {
  key: string;
  title: string;
  sub: string;
  thumb: string | null;
  url: string;
}

interface QuickSearchData {
  recent?: Recent[];
  /** Keep recent searches on the card. On by default; stored only on this phone. */
  remember?: boolean;
  /** The last search's results, for engines that show them here. */
  results?: { q: string; items: ResultItem[]; at: number };
}

const MAX_RECENT = 5;
const COLLAPSED_RECENT = 1;
const COLLAPSED_RESULTS = 2;

interface Engine {
  type: Extract<WidgetType, 'google' | 'youtube'>;
  name: string;
  title: string;
  placeholder: string;
  Icon: WidgetDefinition['Icon'];
  url: (query: string) => string;
  /** With a key for `service`, searches show their results in the card instead of opening the app. */
  inline?: {
    service: ServiceId;
    search: (key: string, query: string) => Promise<ResultItem[]>;
  };
}

/**
 * Type-and-go search card (Ratio's "Google search"): a field, plus recent
 * queries to rerun. Searches open in the engine's app / browser - or, for
 * engines with a search service and a key (Connections), come back as results
 * in the card itself.
 */
function makeQuickSearch(engine: Engine): WidgetDefinition {
  function Body({ card, expanded, narrow, header, update }: WidgetBodyProps) {
    const data = card.data as QuickSearchData;
    const recent = data.recent ?? [];
    const remember = data.remember !== false;
    const colors = useColors();
    const fonts = useFontFamily();
    const now = useNow();
    const [query, setQuery] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const asking = useRef(false);
    // Always read (hooks can't be conditional); only used by engines that show results here.
    const key = useConnectionsStore((state) => (engine.inline ? state.keys[engine.inline.service] : undefined));
    const inline = engine.inline && key ? { search: engine.inline.search, key } : null;

    const run = (raw: string) => {
      const q = raw.trim();
      // One at a time: each search here costs quota, and a slow one would replace a later one's results.
      if (!q || asking.current) return;
      const nextRecent = remember ? [{ q, at: Date.now() }, ...recent.filter((r) => r.q !== q)].slice(0, MAX_RECENT) : recent;
      setQuery('');
      if (!inline) {
        if (remember) update({ recent: nextRecent });
        void Linking.openURL(engine.url(q));
        return;
      }
      asking.current = true;
      setBusy(true);
      setError(null);
      inline
        .search(inline.key, q)
        .then((items) => update({ recent: nextRecent, results: { q, items, at: Date.now() } }))
        .catch((e: unknown) => setError(e instanceof Error ? e.message : `${engine.name} didn’t answer`))
        .finally(() => {
          asking.current = false;
          setBusy(false);
        });
    };

    const shown = expanded ? recent : recent.slice(0, COLLAPSED_RECENT);
    const results = inline ? data.results : undefined;
    const shownResults = results ? (expanded ? results.items : results.items.slice(0, COLLAPSED_RESULTS)) : [];

    return (
      <View style={styles.gap}>
        {header}
        {expanded ? (
          <Surface material="card" radius={22} style={styles.field}>
            <Search size={16} color={colors.textFaint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => run(query)}
              returnKeyType="search"
              placeholder={engine.placeholder}
              placeholderTextColor={colors.textFaint}
              style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
            />
            {busy ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
          </Surface>
        ) : null}

        {error ? <Text style={[styles.ago, { color: colors.danger, fontFamily: fonts.medium }]}>{error}</Text> : null}

        {results && shownResults.length > 0 ? (
          <View style={styles.results}>
            <Text style={[styles.resultsCaption, { color: colors.textFaint, fontFamily: fonts.bold }]} numberOfLines={1}>
              {`RESULTS FOR “${results.q.toUpperCase()}”`}
            </Text>
            {shownResults.map((item) => (
              <Pressable
                key={item.key}
                style={[styles.result, narrow && styles.resultNarrow]}
                onPress={() => {
                  haptics.step();
                  void Linking.openURL(item.url);
                }}
              >
                {item.thumb ? <Image source={{ uri: item.thumb }} style={narrow ? styles.thumbNarrow : styles.thumb} contentFit="cover" transition={150} cachePolicy="memory-disk" /> : null}
                <View style={styles.resultText}>
                  <Text style={[styles.resultTitle, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={[styles.ago, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
                    {item.sub}
                  </Text>
                </View>
              </Pressable>
            ))}
            <Pressable style={styles.seeAll} onPress={() => void Linking.openURL(engine.url(results.q))}>
              <Search size={14} color={colors.accent} />
              <Text style={[styles.seeAllLabel, { color: colors.accentText, fontFamily: fonts.semibold }]}>{narrow ? 'All results' : `All results on ${engine.name}`}</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Recent searches - with results shown, they're what to tap to search again. */}
        {shown.map((item) => (
          <Pressable
            key={item.q}
            onPress={() => run(item.q)}
            onLongPress={() => update({ recent: recent.filter((r) => r.q !== item.q) })}
            style={styles.recent}
          >
            <View style={styles.recentText}>
              <Text style={[styles.query, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
                {`“${item.q}”`}
              </Text>
              <Text style={[styles.ago, { color: colors.textFaint, fontFamily: fonts.medium }]}>{formatAgo(item.at, now)}</Text>
            </View>
            <ChevronRight size={20} color={colors.text} />
          </Pressable>
        ))}
        {!expanded && recent.length === 0 ? (
          <Text style={[styles.ago, { color: colors.textFaint, fontFamily: fonts.regular }]}>Tap the title to search</Text>
        ) : null}
        {expanded && engine.inline && !key ? (
          <Text style={[styles.ago, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            Searches open in {engine.name}. Add a key in the card’s settings (Connections) to see results right here.
          </Text>
        ) : null}
      </View>
    );
  }

  function Settings({ card, update }: WidgetSettingsProps) {
    const data = card.data as QuickSearchData;
    const colors = useColors();
    const fonts = useFontFamily();
    const remember = data.remember !== false;
    return (
      <>
        {engine.inline ? <ConnectionsRow services={[engine.inline.service]} /> : null}
        <SettingRow label="Remember searches">
          <Switch
            value={remember}
            onValueChange={(on) => update(on ? { remember: true } : { remember: false, recent: [] })}
            trackColor={{ false: colors.borderStrong, true: colors.accent }}
            thumbColor={remember ? colors.accentInk : colors.text}
          />
        </SettingRow>
        <SettingRow label="Clear history">
          <SmallButton disabled={(data.recent ?? []).length === 0 && !data.results} onPress={() => update({ recent: [], results: undefined })}>
            <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Clear</Text>
          </SmallButton>
        </SettingRow>
      </>
    );
  }

  return {
    half: true,
    type: engine.type,
    name: engine.name,
    Icon: engine.Icon,
    title: () => engine.title,
    Body,
    Settings,
    summary: (card: RootCard) => {
      const data = card.data as QuickSearchData;
      const last = data.recent?.[0];
      return last ? `Last: “${last.q}”` : engine.placeholder;
    },
  };
}

export const googleWidget = makeQuickSearch({
  type: 'google',
  name: 'Google',
  title: 'Google search',
  placeholder: 'Search Google',
  Icon: GoogleLogo,
  url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
});

export const youtubeWidget = makeQuickSearch({
  type: 'youtube',
  name: 'YouTube',
  title: 'YouTube',
  placeholder: 'Search YouTube',
  Icon: YoutubeLogo,
  // An https link, so the YouTube app picks it up when installed.
  url: youtubeSearchUrl,
  inline: {
    service: 'youtube',
    search: async (key, q) => {
      const videos = await searchYouTube(key, q);
      return videos.map((video) => ({
        key: video.id,
        title: video.title,
        sub: [video.channel, video.publishedAt ? formatAgo(video.publishedAt, Date.now()) : null].filter(Boolean).join(GAP),
        thumb: video.thumb,
        url: videoUrl(video.id),
      }));
    },
  },
});

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  results: {
    gap: 12,
  },
  resultsCaption: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  resultNarrow: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 6,
  },
  thumbNarrow: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 10,
  },
  thumb: {
    width: 96,
    height: 54,
    borderRadius: 10,
  },
  resultText: {
    flex: 1,
    gap: 2,
  },
  resultTitle: {
    fontSize: 14,
    lineHeight: 18,
  },
  seeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  seeAllLabel: {
    fontSize: 13,
  },
  recent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  recentText: {
    flex: 1,
    gap: 2,
  },
  query: {
    fontSize: 15,
  },
  ago: {
    fontSize: 12,
  },
  buttonLabel: {
    fontSize: 13,
  },
});
