import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import * as Clipboard from 'expo-clipboard';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,ClipboardPaste, ExternalLink, Newspaper, Plus, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import {
  fetchFeed,
  loadArticle,
  normaliseUrl,
  PRESET_FEEDS,
  type ArticleBlock,
  type Feed,
  type FeedItem,
  type FeedSource,
} from '@/root/widgets/news/feed';
import { ChipScroll } from '@/ui/ChipScroll';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatAgo } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

interface NewsData {
  feedUrl?: string;
  feed?: Feed;
  /** Your sources, in order. Unset: the presets. */
  sources?: FeedSource[];
  /** The story open full screen. */
  reading?: FeedItem & { source: string };
}

const REFRESH_MS = 20 * 60 * 1000;
const PER_PAGE = 2;

function sourcesOf(data: NewsData): FeedSource[] {
  const list = data.sources ?? PRESET_FEEDS;
  // A feed picked before sources existed stays in the list.
  if (data.feedUrl && !list.some((s) => s.url === data.feedUrl)) {
    return [...list, { title: data.feed?.url === data.feedUrl ? data.feed.title : new URL(data.feedUrl).hostname, url: data.feedUrl }];
  }
  return list;
}

/** Validates a typed feed (or site) address by reading it; adds it to the sources and shows it. */
async function addSource(input: string, data: NewsData, update: (patch: Record<string, unknown>) => void): Promise<void> {
  const feed = await fetchFeed(normaliseUrl(input));
  const sources = sourcesOf(data).filter((s) => s.url !== feed.url);
  update({ sources: [...sources, { title: feed.title, url: feed.url }], feedUrl: feed.url, feed });
}

/**
 * News: an RSS / Atom reader. Your sources as chips in the expanded card (add
 * any feed, or just a site's address); headlines with author and age, flipped
 * with ‹ 1 ›. Tap a story and the card goes full screen with it - the feed's
 * own full text when it carries one, else the page, cleaned up to read.
 */
function NewsBody({ card, expanded, fullscreen, header, update, openFullscreen }: WidgetBodyProps) {
  const data = card.data as NewsData;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const inflight = useRef<string | null>(null);
  const sources = sourcesOf(data);
  const feedUrl = data.feedUrl ?? sources[0]?.url ?? PRESET_FEEDS[0].url;

  useEffect(() => {
    if (inflight.current === feedUrl) return;
    if (data.feed && data.feed.url === feedUrl && now - data.feed.fetchedAt < REFRESH_MS) {
      // Any other source still on its way is no longer wanted.
      inflight.current = null;
      return;
    }
    inflight.current = feedUrl;
    fetchFeed(feedUrl)
      .then((feed) => {
        if (inflight.current !== feedUrl) return;
        setError(null);
        // Keep the source's key the address it was added under.
        update({ feed: { ...feed, url: feedUrl } });
      })
      .catch(() => inflight.current === feedUrl && setError('Couldn’t load this feed'))
      .finally(() => {
        if (inflight.current === feedUrl) inflight.current = null;
      });
    // `update` is recreated every render; the feed URL and staleness drive this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedUrl, data.feed?.fetchedAt, now]);

  // Full screen with a story open: the reader.
  if (fullscreen && data.reading) {
    return <ArticleReader item={data.reading} onBack={() => update({ reading: undefined })} />;
  }

  const items = data.feed?.url === feedUrl ? data.feed.items : [];
  const perPage = fullscreen ? 8 : expanded ? PER_PAGE : 1;
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  const current = Math.min(page, pages - 1);
  const shown = items.slice(current * perPage, current * perPage + perPage);
  const sourceTitle = sources.find((s) => s.url === feedUrl)?.title ?? data.feed?.title ?? 'News';

  const open = (item: FeedItem) => {
    haptics.step();
    update({ reading: { ...item, source: sourceTitle } });
    if (!fullscreen) openFullscreen?.();
  };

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

      {/* Your sources, right here in the card: tap one to read it, + to add a feed. */}
      {expanded || fullscreen ? (
        <ChipScroll contentContainerStyle={styles.sources}>
          {sources.map((source) => {
            const selected = source.url === feedUrl;
            return (
              <PressableSurface
                key={source.url}
                material={selected ? 'accent' : 'inset'}
                radius={15}
                style={styles.sourceChip}
                onPress={() => {
                  if (selected) return;
                  haptics.step();
                  setPage(0);
                  setError(null);
                  update({ feedUrl: source.url });
                }}
              >
                <Text
                  style={[styles.sourceLabel, { color: selected ? colors.accentInk : colors.text, fontFamily: selected ? fonts.semibold : fonts.medium }]}
                  numberOfLines={1}
                >
                  {source.title}
                </Text>
              </PressableSurface>
            );
          })}
          <PressableSurface material="inset" radius={15} style={styles.addChip} onPress={() => setAdding((a) => !a)}>
            {adding ? <X size={15} color={colors.text} /> : <Plus size={16} color={colors.text} />}
          </PressableSurface>
        </ChipScroll>
      ) : null}
      {adding && (expanded || fullscreen) ? (
        <AddFeedField
          onAdd={async (input) => {
            await addSource(input, data, update);
            setPage(0);
            setAdding(false);
          }}
        />
      ) : null}

      {error ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}
      {!error && items.length === 0 ? (
        <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>Loading headlines…</Text>
      ) : null}

      {shown.map((item) => (
        <Pressable key={item.link || item.title} onPress={() => open(item)} style={({ pressed }) => [styles.story, pressed && styles.pressed]}>
          <View style={styles.storyText}>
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
          </View>
          {(expanded || fullscreen) && item.image ? (
            <Image source={{ uri: item.image }} style={styles.thumb} contentFit="cover" transition={150} cachePolicy="memory-disk" />
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

/** The first web address in some copied text ("https://…", or a bare "site.com/feed"). */
function linkIn(text: string): string | null {
  const url = /https?:\/\/[^\s<>"']+/i.exec(text)?.[0];
  if (url) return url;
  const bare = /[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s<>"']*)?/i.exec(text.trim())?.[0];
  return bare ?? null;
}

/**
 * Adding a source: Add from clipboard (copy a feed or site link anywhere, tap
 * once), or type one. Either way it's checked by reading it before it's added.
 */
function AddFeedField({ onAdd }: { onAdd: (input: string) => Promise<void> }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = (input: string) => {
    if (!input || busy) return;
    setBusy(true);
    setError(null);
    onAdd(input)
      .then(() => setText(''))
      .catch(() => setError(`No feed found at ${input} - try the feed’s own address`))
      .finally(() => setBusy(false));
  };
  const submit = () => add(text.trim());
  const fromClipboard = async () => {
    haptics.step();
    const copied = await Clipboard.getStringAsync().catch(() => '');
    const link = linkIn(copied);
    if (!link) {
      setError('Nothing to add - copy a feed or site link first');
      return;
    }
    add(link);
  };
  return (
    <View style={styles.addWrap}>
      <PressableSurface material="accent" radius={22} style={styles.clipboardButton} onPress={() => void fromClipboard()}>
        {busy ? <ActivityIndicator size="small" color={colors.accentInk} /> : <ClipboardPaste size={18} color={colors.accentInk} />}
        <Text style={[styles.clipboardLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>
          {busy ? 'Adding…' : 'Add from clipboard'}
        </Text>
      </PressableSurface>
      <Surface material="inset" radius={22} style={styles.field}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          placeholder="Feed or site - theverge.com"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
        />
        {busy ? (
          <ActivityIndicator size="small" color={colors.textFaint} />
        ) : (
          <Pressable hitSlop={8} onPress={submit}>
            <Plus size={20} color={text.trim() ? colors.accent : colors.textFaint} />
          </Pressable>
        )}
      </Surface>
      {error ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}
    </View>
  );
}

/**
 * A story, readable, in the full-screen card: its picture, headline, source
 * and time, then the text - headings, paragraphs, quotes, lists and pictures.
 */
function ArticleReader({ item, onBack }: { item: NonNullable<NewsData['reading']>; onBack: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const [article, setArticle] = useState<{ blocks: ArticleBlock[]; image: string | null } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setArticle(null);
    setFailed(false);
    loadArticle(item.link)
      .then((result) => !cancelled && setArticle(result))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [item.link]);

  const hero = article?.image ?? item.image ?? null;
  // The lead picture is shown up top; don't repeat it as the first block.
  const blocks = (article?.blocks ?? []).filter((b, i) => !(i < 3 && b.type === 'image' && hero && sameImage(b.src, hero)));

  return (
    <View style={styles.reader}>
      <View style={styles.readerBar}>
        <Pressable hitSlop={10} onPress={onBack} style={styles.back}>
          <ArrowLeft size={20} color={colors.text} />
          <Text style={[styles.backLabel, { color: colors.text, fontFamily: fonts.medium }]}>{item.source}</Text>
        </Pressable>
        <Pressable hitSlop={10} onPress={() => item.link && void Linking.openURL(item.link)}>
          <ExternalLink size={19} color={colors.textMuted} />
        </Pressable>
      </View>

      {hero ? <Image source={{ uri: hero }} style={styles.hero} contentFit="cover" transition={200} cachePolicy="memory-disk" /> : null}
      <Text style={[styles.readerTitle, { color: colors.text, fontFamily: fonts.heavy }]}>{item.title}</Text>
      <Text style={[styles.byline, { color: colors.textFaint, fontFamily: fonts.medium }]}>
        {[item.author, item.date ? formatAgo(item.date, now) : null].filter(Boolean).join(', ')}
      </Text>

      {!article && !failed ? <ActivityIndicator color={colors.textFaint} style={styles.loading} /> : null}
      {failed || (article && blocks.length === 0) ? (
        <View style={styles.readerFallback}>
          <Text style={[styles.paragraph, { color: colors.textMuted, fontFamily: fonts.regular }]}>{item.snippet}</Text>
          <PressableSurface material="accent" radius={20} style={styles.openButton} onPress={() => item.link && void Linking.openURL(item.link)}>
            <Text style={[styles.openLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Read it on the site</Text>
          </PressableSurface>
        </View>
      ) : null}

      {blocks.map((block, i) => {
        switch (block.type) {
          case 'heading':
            return (
              <Text key={i} style={[styles.heading, { color: colors.text, fontFamily: fonts.bold }]}>
                {block.text}
              </Text>
            );
          case 'quote':
            return (
              <View key={i} style={[styles.quote, { borderLeftColor: colors.accent }]}>
                <Text style={[styles.paragraph, { color: colors.text, fontFamily: fonts.medium }]}>{block.text}</Text>
              </View>
            );
          case 'item':
            return (
              <Text key={i} style={[styles.paragraph, { color: colors.text, fontFamily: fonts.regular }]}>
                {'•  '}
                {block.text}
              </Text>
            );
          case 'image':
            return (
              <View key={i} style={styles.figure}>
                <Image source={{ uri: block.src }} style={styles.inlineImage} contentFit="cover" transition={150} cachePolicy="memory-disk" />
                {block.caption ? (
                  <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.regular }]}>{block.caption}</Text>
                ) : null}
              </View>
            );
          default:
            return (
              <Text key={i} style={[styles.paragraph, { color: colors.text, fontFamily: fonts.regular }]}>
                {block.text}
              </Text>
            );
        }
      })}
    </View>
  );
}

/** Same picture at a different size (…/800/x.jpg vs …/240/x.jpg): compare the file name. */
function sameImage(a: string, b: string): boolean {
  const name = (u: string) => u.split('?')[0].split('/').pop() ?? u;
  return a === b || name(a) === name(b);
}

function NewsSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as NewsData;
  const colors = useColors();
  const fonts = useFontFamily();
  const sources = sourcesOf(data);
  const missingPresets = PRESET_FEEDS.filter((p) => !sources.some((s) => s.url === p.url));
  const move = (from: number, by: number) => {
    const next = [...sources];
    next.splice(from + by, 0, next.splice(from, 1)[0]);
    update({ sources: next });
  };

  return (
    <>
      {sources.map((source, i) => (
        <SettingRow key={source.url} label={source.title}>
          <View style={styles.reorder}>
            <SmallButton disabled={i === 0} onPress={() => move(i, -1)}>
              <ChevronUp size={16} color={i === 0 ? colors.textFaint : colors.text} />
            </SmallButton>
            <SmallButton disabled={i === sources.length - 1} onPress={() => move(i, 1)}>
              <ChevronDown size={16} color={i === sources.length - 1 ? colors.textFaint : colors.text} />
            </SmallButton>
            <SmallButton
              disabled={sources.length < 2}
              onPress={() => {
                const next = sources.filter((s) => s.url !== source.url);
                update({ sources: next, ...(data.feedUrl === source.url ? { feedUrl: next[0]?.url, feed: undefined } : {}) });
              }}
            >
              <X size={16} color={colors.text} />
            </SmallButton>
          </View>
        </SettingRow>
      ))}
      {missingPresets.map((preset) => (
        <SettingRow key={preset.url} label={preset.title}>
          <SmallButton onPress={() => update({ sources: [...sources, preset] })}>
            <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Add</Text>
          </SmallButton>
        </SettingRow>
      ))}
      <AddFeedField onAdd={(input) => addSource(input, data, update)} />
    </>
  );
}

export const newsWidget: WidgetDefinition = {
  polls: true,
  type: 'news',
  name: 'News',
  Icon: Newspaper,
  title: (card: RootCard) => {
    const data = card.data as NewsData;
    const sources = sourcesOf(data);
    return sources.find((s) => s.url === data.feedUrl)?.title ?? data.feed?.title ?? 'News';
  },
  Body: NewsBody,
  Settings: NewsSettings,
  summary: (card: RootCard) => (card.data as NewsData).feed?.items[0]?.title ?? 'Headlines',
  // Closing the full screen puts the story away: the card shows headlines again.
  onFullscreenClose: (card, update) => {
    if ((card.data as NewsData).reading) update({ reading: undefined });
  },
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
  reorder: {
    flexDirection: 'row',
    gap: 6,
  },
  pageLabel: {
    fontSize: 14,
  },
  sources: {
    gap: 6,
  },
  sourceChip: {
    height: 30,
    maxWidth: 170,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  sourceLabel: {
    fontSize: 13,
  },
  addChip: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addWrap: {
    gap: 6,
  },
  clipboardButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
  },
  clipboardLabel: {
    fontSize: 14,
  },
  note: {
    fontSize: 13,
  },
  story: {
    flexDirection: 'row',
    gap: 12,
  },
  storyText: {
    flex: 1,
    gap: 3,
  },
  thumb: {
    width: 76,
    height: 76,
    borderRadius: 12,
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
  reader: {
    gap: 14,
  },
  readerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backLabel: {
    fontSize: 15,
  },
  hero: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 18,
  },
  readerTitle: {
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: -0.3,
  },
  loading: {
    paddingVertical: 24,
  },
  readerFallback: {
    gap: 14,
  },
  openButton: {
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  openLabel: {
    fontSize: 15,
  },
  heading: {
    fontSize: 19,
    lineHeight: 25,
    marginTop: 6,
  },
  paragraph: {
    fontSize: 16,
    lineHeight: 25,
  },
  quote: {
    borderLeftWidth: 3,
    paddingLeft: 14,
  },
  figure: {
    gap: 6,
  },
  inlineImage: {
    width: '100%',
    aspectRatio: 16 / 10,
    borderRadius: 14,
  },
  caption: {
    fontSize: 12,
    lineHeight: 17,
  },
});
