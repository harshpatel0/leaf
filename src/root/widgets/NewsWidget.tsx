import * as Linking from 'expo-linking';
import { ChevronLeft, ChevronRight, Newspaper, Plus } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { fetchFeed, PRESET_FEEDS, type Feed } from '@/root/widgets/news/feed';
import { Surface } from '@/ui/Surface';
import { formatAgo } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

interface NewsData {
  feedUrl?: string;
  feed?: Feed;
}

const REFRESH_MS = 20 * 60 * 1000;
const PER_PAGE = 2;

/**
 * News (RSS / Atom): the feed's name as the title, headlines with author and
 * age, a snippet, and pages you flip with ‹ 1 ›. Tap a story to read it.
 */
function NewsBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as NewsData;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef(false);
  const feedUrl = data.feedUrl ?? PRESET_FEEDS[0].url;

  useEffect(() => {
    if (inflight.current) return;
    if (data.feed && data.feed.url === feedUrl && now - data.feed.fetchedAt < REFRESH_MS) return;
    inflight.current = true;
    fetchFeed(feedUrl)
      .then((feed) => {
        setError(null);
        update({ feed });
      })
      .catch(() => setError('Couldn’t load this feed'))
      .finally(() => {
        inflight.current = false;
      });
    // `update` is recreated every render; the feed URL and staleness drive this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedUrl, data.feed?.fetchedAt, now]);

  const items = data.feed?.url === feedUrl ? data.feed.items : [];
  const perPage = fullscreen ? 8 : expanded ? PER_PAGE : 1;
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const current = Math.min(page, pages - 1);
  const shown = items.slice(current * perPage, current * perPage + perPage);

  return (
    <View style={styles.gap}>
      <View style={styles.top}>
        <View style={styles.headerCol}>{header}</View>
        {expanded || fullscreen ? (
          <View style={styles.pager}>
            <Pressable hitSlop={8} disabled={current === 0} onPress={() => setPage(current - 1)}>
              <ChevronLeft size={18} color={current === 0 ? colors.textFaint : colors.text} />
            </Pressable>
            <Text style={[styles.pageLabel, { color: colors.text, fontFamily: fonts.semibold }]}>{current + 1}</Text>
            <Pressable hitSlop={8} disabled={current >= pages - 1} onPress={() => setPage(current + 1)}>
              <ChevronRight size={18} color={current >= pages - 1 ? colors.textFaint : colors.text} />
            </Pressable>
          </View>
        ) : null}
      </View>

      {error ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}
      {!error && items.length === 0 ? (
        <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>Loading headlines…</Text>
      ) : null}

      {shown.map((item) => (
        <Pressable
          key={item.link || item.title}
          onPress={() => {
            haptics.select();
            if (item.link) void Linking.openURL(item.link);
          }}
          style={({ pressed }) => [styles.story, pressed && styles.pressed]}
        >
          <Text style={[styles.headline, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={3}>
            {item.title}
          </Text>
          <Text style={[styles.byline, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
            {[item.author, item.date ? formatAgo(item.date, now) : null].filter(Boolean).join(', ')}
          </Text>
          {expanded || fullscreen ? (
            <Text style={[styles.snippet, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={fullscreen ? 5 : 3}>
              {item.snippet}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

function NewsSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as NewsData;
  const colors = useColors();
  const fonts = useFontFamily();
  const [custom, setCustom] = useState('');
  const feedUrl = data.feedUrl ?? PRESET_FEEDS[0].url;

  return (
    <>
      {PRESET_FEEDS.map((preset) => (
        <SettingRow key={preset.url} label={preset.title}>
          <SmallButton selected={feedUrl === preset.url} onPress={() => update({ feedUrl: preset.url, feed: undefined })}>
            <Text
              style={[
                styles.buttonLabel,
                { color: feedUrl === preset.url ? colors.accentInk : colors.text, fontFamily: fonts.medium },
              ]}
            >
              {feedUrl === preset.url ? 'Showing' : 'Show'}
            </Text>
          </SmallButton>
        </SettingRow>
      ))}
      <Surface material="inset" radius={22} style={styles.field}>
        <TextInput
          value={custom}
          onChangeText={setCustom}
          placeholder="Any RSS or Atom feed URL"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
        />
        <Pressable
          hitSlop={8}
          onPress={() => {
            const url = custom.trim();
            if (!/^https?:\/\//i.test(url)) return;
            update({ feedUrl: url, feed: undefined });
            setCustom('');
          }}
        >
          <Plus size={20} color={custom.trim() ? colors.accent : colors.textFaint} />
        </Pressable>
      </Surface>
    </>
  );
}

export const newsWidget: WidgetDefinition = {
  type: 'news',
  name: 'News',
  Icon: Newspaper,
  title: (card: RootCard) => (card.data as NewsData).feed?.title ?? 'News',
  Body: NewsBody,
  Settings: NewsSettings,
  summary: (card: RootCard) => (card.data as NewsData).feed?.items[0]?.title ?? 'Headlines',
};

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerCol: {
    flex: 1,
  },
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pageLabel: {
    fontSize: 14,
  },
  note: {
    fontSize: 13,
  },
  story: {
    gap: 3,
  },
  pressed: {
    opacity: 0.6,
  },
  headline: {
    fontSize: 16,
    lineHeight: 21,
  },
  byline: {
    fontSize: 12,
  },
  snippet: {
    fontSize: 13,
    lineHeight: 19,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
    marginTop: 6,
  },
  input: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  buttonLabel: {
    fontSize: 13,
  },
});
