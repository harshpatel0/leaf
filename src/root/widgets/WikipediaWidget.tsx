import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { BookOpen, Maximize2, Search, Shuffle } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useNow } from '@/hooks/useNow';
import { useFontFamily } from '@/hooks/useFontFamily';
import { subjectOf } from '@/assistant/specifiers';
import { TextSetting } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import {
  fetchArticle,
  fetchRandom,
  fetchRelated,
  fetchSummary,
  fetchToday,
  pageUrl,
  searchWikipedia,
  type WikiBlock,
  type WikiPage,
  type Today,
  type WikiSummary,
} from '@/root/widgets/wikipedia/api';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

interface WikipediaData {
  /** Wikipedia's language code: "en", "de", "simple"… */
  lang?: string;
  /** The article the card is showing. */
  page?: WikiPage;
  /** Its summary (with `key`: the title it was asked for, since redirects change it). */
  summary?: WikiSummary & { key: string };
  /** Wikipedia's day (featured article and events), shown while nothing is picked. Refetched each new day. */
  today?: Today;
  /** The last search's results, until you pick one. */
  results?: { q: string; pages: WikiPage[] };
  /** Something to look up as soon as the card is on screen (from the Leaf command line): shows the best match. */
  pending?: string;
}

const TODAY_RETRY_MS = 5 * 60_000;

const langOf = (data: WikipediaData) => data.lang?.trim() || 'en';

/** Whole articles read this session, so opening one again (or going full screen after expanding) is instant. */
const articles = new Map<string, WikiBlock[]>();

/**
 * Wikipedia: search it from the card, or hit shuffle for a random article. The card shows one
 * article, as much of it as there's room for: its summary collapsed, the summary and the next
 * paragraph expanded, and the whole article full screen.
 */
function WikipediaBody({ card, expanded, fullscreen, header, update, openFullscreen }: WidgetBodyProps) {
  const data = card.data as WikipediaData;
  const colors = useColors();
  const fonts = useFontFamily();
  const lang = langOf(data);
  const page = data.page;
  const now = useNow();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const working = useRef(false);
  const open = expanded || fullscreen;

  /** Runs a lookup once at a time, showing the spinner and any error. */
  const work = (job: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    job()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Wikipedia didn’t answer'))
      .finally(() => {
        working.current = false;
        setBusy(false);
      });
  };

  const show = (next: WikiPage) => {
    haptics.step();
    setError(null);
    update({ page: next, summary: undefined, results: undefined });
  };

  const search = (raw: string, showBest = false) => {
    const q = raw.trim();
    if (!q) return;
    setQuery('');
    work(async () => {
      let pages = await searchWikipedia(lang, q);
      // A question rather than a name ("what is the internet"): look up what it's about.
      const subject = pages.length === 0 ? subjectOf(q) : null;
      if (subject && subject.toLowerCase() !== q.toLowerCase()) pages = await searchWikipedia(lang, subject);
      if (pages.length === 0) throw new Error(`Nothing on Wikipedia for “${subject ?? q}”`);
      if (showBest) show(pages[0]);
      else update({ results: { q, pages } });
    });
  };

  const random = () =>
    work(async () => {
      const found = await fetchRandom(lang);
      haptics.step();
      update({ page: { title: found.title, description: found.description, thumb: found.thumb }, summary: { ...found, key: found.title }, results: undefined });
    });

  // A lookup handed over by the command line.
  const pending = data.pending;
  useEffect(() => {
    // One at a time: a lookup that arrives during another waits its turn.
    if (!pending || busy) return;
    update({ pending: undefined });
    search(pending, true);
    // `update` and `search` are recreated every render; the pending lookup drives this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, busy]);

  // The summary for the article on show, fetched when it's picked (or the language changes).
  const wanted = page?.title;
  const haveKey = data.summary?.key;
  useEffect(() => {
    if (!wanted || haveKey === wanted) return;
    let cancelled = false;
    fetchSummary(lang, wanted)
      .then((summary) => !cancelled && update({ summary: { ...summary, key: wanted } }))
      .catch(() => !cancelled && setError('Couldn’t load that article'));
    return () => {
      cancelled = true;
    };
    // `update` is recreated every render; which article is wanted drives this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, haveKey, lang]);

  // Nothing picked: Wikipedia's day, fetched once per day.
  const d = new Date(now);
  const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayDay = data.today?.day;
  const [todayRetry, setTodayRetry] = useState(0);
  useEffect(() => {
    if (page || todayDay === dayKey) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    fetchToday(lang, new Date())
      .then((today) => !cancelled && update({ today }))
      .catch(() => {
        // Offline as the day began, say: without another go, yesterday's would stay all day.
        if (!cancelled) retry = setTimeout(() => setTodayRetry((n) => n + 1), TODAY_RETRY_MS);
      });
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
    // `update` is recreated every render; whether there's a page and which day is saved drive this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, todayDay, dayKey, lang, todayRetry]);
  const today = data.today;

  // The whole article, once there's room for more than the summary.
  const cacheKey = page ? `${lang}/${page.title}` : null;
  const [blocks, setBlocks] = useState<WikiBlock[] | null>(cacheKey ? (articles.get(cacheKey) ?? null) : null);
  const [articleFailed, setArticleFailed] = useState(false);
  useEffect(() => {
    if (!open || !page || !cacheKey) return;
    setArticleFailed(false);
    const cached = articles.get(cacheKey);
    if (cached) {
      setBlocks(cached);
      return;
    }
    let cancelled = false;
    setBlocks(null);
    fetchArticle(lang, page.title)
      .then((result) => {
        articles.set(cacheKey, result);
        if (!cancelled) setBlocks(result);
      })
      .catch(() => !cancelled && setArticleFailed(true));
    return () => {
      cancelled = true;
    };
  }, [open, page, cacheKey, lang]);

  // Articles like this one, once there's room for them.
  const [related, setRelated] = useState<{ key: string; pages: WikiPage[] } | null>(null);
  useEffect(() => {
    if (!open || !cacheKey || related?.key === cacheKey) return;
    let cancelled = false;
    fetchRelated(lang, page?.title ?? '')
      .then((pages) => !cancelled && setRelated({ key: cacheKey, pages }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, cacheKey, lang, page?.title, related?.key]);

  const summary = data.summary && data.summary.key === page?.title ? data.summary : null;
  const thumb = summary?.image ?? summary?.thumb ?? page?.thumb ?? null;
  const description = summary?.description ?? page?.description ?? null;
  const link = summary?.url ?? (page ? pageUrl(lang, page.title) : '');

  // The paragraph after the summary (the summary is the article's opening, so skip what it already says).
  const extract = summary?.extract ?? '';
  const nextParagraph =
    blocks?.find((b) => b.type === 'paragraph' && b.text.length > 60 && !extract.includes(b.text.slice(0, 50)))?.text ?? null;

  return (
    <View style={styles.gap}>
      {header}

      {open ? (
        <View style={styles.fieldRow}>
          <Surface material="card" radius={22} style={styles.field}>
            <Search size={16} color={colors.textFaint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => search(query)}
              returnKeyType="search"
              placeholder="Search Wikipedia"
              placeholderTextColor={colors.textFaint}
              style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
            />
            {busy ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
          </Surface>
          <PressableSurface material="inset" radius={22} style={styles.shuffle} onPress={random}>
            <Shuffle size={18} color={colors.text} />
          </PressableSurface>
        </View>
      ) : null}

      {error ? <Text style={[styles.small, { color: colors.danger, fontFamily: fonts.medium }]}>{error}</Text> : null}

      {/* Search results, until you pick one. */}
      {open && data.results ? (
        <View style={styles.gap}>
          <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]} numberOfLines={1}>
            {`RESULTS FOR “${data.results.q.toUpperCase()}”`}
          </Text>
          {data.results.pages.map((result) => (
            <Pressable key={result.title} style={styles.result} onPress={() => show(result)}>
              {result.thumb ? (
                <Image source={{ uri: result.thumb }} style={styles.thumb} contentFit="cover" transition={150} cachePolicy="memory-disk" />
              ) : (
                <View style={[styles.thumb, styles.noThumb, { backgroundColor: colors.borderStrong }]}>
                  <BookOpen size={18} color={colors.textFaint} />
                </View>
              )}
              <View style={styles.resultText}>
                <Text style={[styles.resultTitle, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
                  {result.title}
                </Text>
                {result.description ? (
                  <Text style={[styles.small, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={2}>
                    {result.description}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* The article on show. */}
      {page && !(open && data.results) ? (
        <View style={styles.gap}>
          {fullscreen && thumb ? (
            <Image source={{ uri: thumb }} style={styles.hero} contentFit="cover" transition={200} cachePolicy="memory-disk" />
          ) : null}

          <View style={styles.titleRow}>
            {!fullscreen && thumb ? (
              <Image source={{ uri: thumb }} style={styles.thumb} contentFit="cover" transition={150} cachePolicy="memory-disk" />
            ) : null}
            <View style={styles.resultText}>
              <Text style={[fullscreen ? styles.bigTitle : styles.title, { color: colors.text, fontFamily: fonts.heavy }]} numberOfLines={fullscreen ? 3 : 2}>
                {summary?.title || page.title}
              </Text>
              {description ? (
                <Text style={[styles.small, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={fullscreen ? 3 : 2}>
                  {description}
                </Text>
              ) : null}
            </View>
          </View>

          {fullscreen ? (
            // The whole article. Its opening is there straight away (the summary); the rest follows.
            <>
              {!blocks && extract ? <Text style={[styles.paragraph, { color: colors.text, fontFamily: fonts.regular }]}>{extract}</Text> : null}
              {!blocks && !articleFailed ? <ActivityIndicator color={colors.textFaint} style={styles.loading} /> : null}
              {blocks?.map((block, i) =>
                block.type === 'heading' ? (
                  <Text key={i} style={[styles.heading, { color: colors.text, fontFamily: fonts.bold }]}>
                    {block.text}
                  </Text>
                ) : block.type === 'subheading' ? (
                  <Text key={i} style={[styles.subheading, { color: colors.text, fontFamily: fonts.semibold }]}>
                    {block.text}
                  </Text>
                ) : (
                  <Text key={i} style={[styles.paragraph, { color: colors.text, fontFamily: fonts.regular }]}>
                    {block.text}
                  </Text>
                ),
              )}
              {articleFailed ? (
                <PressableSurface material="accent" radius={20} style={styles.button} onPress={() => void Linking.openURL(link)}>
                  <Text style={[styles.buttonLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Read it on Wikipedia</Text>
                </PressableSurface>
              ) : null}
            </>
          ) : (
            <>
              {extract ? (
                <Text style={[styles.paragraph, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={expanded ? undefined : 5}>
                  {extract}
                </Text>
              ) : summary || error ? null : (
                <ActivityIndicator color={colors.textFaint} style={styles.loading} />
              )}
              {expanded && nextParagraph ? (
                <Text style={[styles.paragraph, { color: colors.textMuted, fontFamily: fonts.regular }]}>{nextParagraph}</Text>
              ) : null}
              {expanded && !nextParagraph && !blocks && !articleFailed ? (
                <ActivityIndicator color={colors.textFaint} style={styles.loading} />
              ) : null}
              {expanded ? (
                <Pressable
                  style={styles.more}
                  onPress={() => {
                    haptics.step();
                    openFullscreen?.();
                  }}
                >
                  <Maximize2 size={14} color={colors.accent} />
                  <Text style={[styles.moreLabel, { color: colors.accentText, fontFamily: fonts.semibold }]}>Read the whole article</Text>
                </Pressable>
              ) : null}
            </>
          )}

          {open && related?.key === cacheKey && related.pages.length > 0 ? (
            <View style={styles.gap}>
              <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]}>RELATED ARTICLES</Text>
              {related.pages.slice(0, fullscreen ? 6 : 3).map((item) => (
                <Pressable key={item.title} style={styles.result} onPress={() => show(item)}>
                  <View style={styles.resultText}>
                    <Text style={[styles.resultTitle, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {item.description ? (
                      <Text style={[styles.small, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
                        {item.description}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}

          {open ? (
            <Pressable
              style={styles.more}
              onPress={() => {
                haptics.step();
                update({ page: undefined, summary: undefined });
              }}
            >
              <Text style={[styles.moreLabel, { color: colors.textMuted, fontFamily: fonts.semibold }]}>← Today on Wikipedia</Text>
            </Pressable>
          ) : null}

          {open ? (
            <Text style={[styles.credit, { color: colors.textFaint, fontFamily: fonts.regular }]} onPress={() => void Linking.openURL(link)}>
              Text from Wikipedia, available under CC BY-SA 4.0.
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Nothing picked yet: Wikipedia's day - the featured article, and what happened on this date. */}
      {!page && !(open && data.results) ? (
        today ? (
          <View style={styles.gap}>
            {today.featured ? (
              <Pressable
                style={styles.gap}
                onPress={() => {
                  const featured = today.featured as WikiSummary;
                  haptics.step();
                  update({
                    page: { title: featured.title, description: featured.description, thumb: featured.thumb },
                    summary: { ...featured, key: featured.title },
                    results: undefined,
                  });
                }}
              >
                <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]}>TODAY’S FEATURED ARTICLE</Text>
                <View style={styles.titleRow}>
                  {today.featured.thumb ? (
                    <Image source={{ uri: today.featured.thumb }} style={styles.thumb} contentFit="cover" transition={150} cachePolicy="memory-disk" />
                  ) : null}
                  <View style={styles.resultText}>
                    <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }]} numberOfLines={2}>
                      {today.featured.title}
                    </Text>
                    {today.featured.description ? (
                      <Text style={[styles.small, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={2}>
                        {today.featured.description}
                      </Text>
                    ) : null}
                  </View>
                </View>
                <Text
                  style={[styles.paragraph, { color: colors.textMuted, fontFamily: fonts.regular }]}
                  numberOfLines={fullscreen ? undefined : expanded ? 7 : 4}
                >
                  {today.featured.extract}
                </Text>
              </Pressable>
            ) : null}

            {open && today.events.length > 0 ? (
              <View style={styles.gap}>
                <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]}>ON THIS DAY</Text>
                {today.events.slice(0, fullscreen ? 12 : 4).map((event) => (
                  <Pressable
                    key={`${event.year}-${event.text.slice(0, 24)}`}
                    style={styles.eventRow}
                    disabled={!event.page}
                    onPress={() => event.page && show(event.page)}
                  >
                    <Text style={[styles.year, { color: colors.accentText, fontFamily: fonts.bold }]}>{event.year}</Text>
                    <Text style={[styles.eventText, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={fullscreen ? 4 : 3}>
                      {event.text}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.small, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            {open ? 'Search for something, or shuffle for a random article.' : 'Tap the title to search'}
          </Text>
        )
      ) : null}
    </View>
  );
}

function WikipediaSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as WikipediaData;
  return (
    <TextSetting
      label="Language (en, es, fr, de…)"
      value={data.lang ?? 'en'}
      placeholder="en"
      width={90}
      onSave={(lang) => update({ lang: lang || undefined, results: undefined, summary: undefined, today: undefined })}
    />
  );
}

export const wikipediaWidget: WidgetDefinition = {
  type: 'wikipedia',
  name: 'Wikipedia',
  Icon: BookOpen,
  title: () => 'Wikipedia',
  Body: WikipediaBody,
  Settings: WikipediaSettings,
  summary: (card: RootCard) => (card.data as WikipediaData).page?.title ?? 'Search Wikipedia',
};

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  field: {
    flex: 1,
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
  shuffle: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  small: {
    fontSize: 12,
    lineHeight: 17,
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
  },
  noThumb: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultText: {
    flex: 1,
    gap: 2,
  },
  resultTitle: {
    fontSize: 15,
  },
  title: {
    fontSize: 20,
    letterSpacing: -0.3,
  },
  bigTitle: {
    fontSize: 30,
    letterSpacing: -0.5,
  },
  hero: {
    width: '100%',
    height: 200,
    borderRadius: 16,
  },
  heading: {
    fontSize: 20,
    marginTop: 8,
  },
  subheading: {
    fontSize: 17,
    marginTop: 4,
  },
  paragraph: {
    fontSize: 15,
    lineHeight: 22,
  },
  loading: {
    marginVertical: 12,
  },
  eventRow: {
    flexDirection: 'row',
    gap: 12,
  },
  year: {
    width: 44,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  eventText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  moreLabel: {
    fontSize: 13,
  },
  button: {
    alignSelf: 'flex-start',
    paddingHorizontal: 18,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: {
    fontSize: 14,
  },
  credit: {
    fontSize: 10,
  },
});
