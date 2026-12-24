import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { ChevronRight, Lightbulb, Search } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';
import { fetchAnswer, hasAnswer, searchUrl, type Answer } from '@/root/widgets/duckduckgo/api';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

interface DuckDuckGoData {
  /** The last question and what DuckDuckGo said. */
  result?: { q: string; answer: Answer; at: number };
  /** A question to ask as soon as the card is on screen (from the Leaf command line). */
  pending?: string;
}

/**
 * DuckDuckGo instant answers: type a question, get the answer, a short summary and related
 * topics right in the card. No account or key. It only knows what DuckDuckGo has an instant
 * answer for (facts, definitions, conversions, people, places) - the rest opens as a search.
 */
function DuckDuckGoBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as DuckDuckGoData;
  const colors = useColors();
  const fonts = useFontFamily();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asking = useRef(false);

  const ask = (raw: string) => {
    const q = raw.trim();
    if (!q || asking.current) return;
    asking.current = true;
    setBusy(true);
    setError(null);
    setQuery('');
    fetchAnswer(q)
      .then((answer) => update({ result: { q, answer, at: Date.now() } }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'DuckDuckGo didn’t answer'))
      .finally(() => {
        asking.current = false;
        setBusy(false);
      });
  };

  // A question handed over by the command line.
  const pending = data.pending;
  useEffect(() => {
    // One at a time: a question that arrives during another waits its turn.
    if (!pending || busy) return;
    update({ pending: undefined });
    ask(pending);
    // `update` and `ask` are recreated every render; the pending question drives this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, busy]);

  const result = data.result;
  const answer = result?.answer;
  const open = expanded || fullscreen;
  const found = answer ? hasAnswer(answer) : false;

  return (
    <View style={styles.gap}>
      {header}

      {open ? (
        <Surface material="card" radius={22} style={styles.field}>
          <Search size={16} color={colors.textFaint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => ask(query)}
            returnKeyType="search"
            placeholder="Ask - “capital of peru”, “5 km in miles”"
            placeholderTextColor={colors.textFaint}
            style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
          />
          {busy ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
        </Surface>
      ) : null}

      {error ? <Text style={[styles.small, { color: colors.danger, fontFamily: fonts.medium }]}>{error}</Text> : null}

      {!result && !open ? (
        <Text style={[styles.small, { color: colors.textFaint, fontFamily: fonts.regular }]}>Tap the title to ask</Text>
      ) : null}

      {result && answer ? (
        <View style={styles.gap}>
          <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]} numberOfLines={1}>
            {`“${result.q.toUpperCase()}”`}
          </Text>

          {answer.answer ? <Text style={[styles.answer, { color: colors.accentText, fontFamily: fonts.bold }]}>{answer.answer}</Text> : null}

          {answer.abstract ? (
            <View style={styles.summaryRow}>
              <View style={styles.summaryText}>
                {answer.heading ? <Text style={[styles.heading, { color: colors.text, fontFamily: fonts.bold }]}>{answer.heading}</Text> : null}
                <Text style={[styles.abstract, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={open ? (fullscreen ? 14 : 8) : 3}>
                  {answer.abstract}
                </Text>
              </View>
              {open && answer.image ? <Image source={{ uri: answer.image }} style={styles.image} contentFit="contain" transition={150} cachePolicy="memory-disk" /> : null}
            </View>
          ) : null}

          {open && answer.sourceUrl ? (
            <Pressable onPress={() => void Linking.openURL(answer.sourceUrl as string)}>
              <Text style={[styles.small, { color: colors.accentText, fontFamily: fonts.semibold }]}>More from {answer.source ?? 'the source'}</Text>
            </Pressable>
          ) : null}

          {open && answer.related.length > 0 ? (
            <View style={styles.related}>
              <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]}>RELATED</Text>
              {answer.related.slice(0, fullscreen ? 6 : 3).map((topic) => (
                <Pressable
                  key={topic.url}
                  style={styles.topic}
                  onPress={() => {
                    haptics.step();
                    // "Peru - a country in South America…": ask about the part before the dash.
                    ask(topic.text.split(/\s[-–]\s/)[0].slice(0, 80));
                  }}
                >
                  <Text style={[styles.topicText, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={2}>
                    {topic.text}
                  </Text>
                  <ChevronRight size={16} color={colors.textFaint} />
                </Pressable>
              ))}
            </View>
          ) : null}

          {!found ? (
            <Text style={[styles.small, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              DuckDuckGo has no instant answer for that.
            </Text>
          ) : null}

          {open ? (
            <PressableSurface
              material={found ? 'inset' : 'accent'}
              radius={20}
              style={styles.button}
              onPress={() => void Linking.openURL(searchUrl(result.q))}
            >
              <Text style={[styles.buttonLabel, { color: found ? colors.text : colors.accentInk, fontFamily: fonts.semibold }]}>
                Search on DuckDuckGo
              </Text>
            </PressableSurface>
          ) : null}
        </View>
      ) : null}

      {open ? (
        <Text style={[styles.credit, { color: colors.textFaint, fontFamily: fonts.regular }]}>Answers from DuckDuckGo</Text>
      ) : null}
    </View>
  );
}

export const duckDuckGoWidget: WidgetDefinition = {
  type: 'duckduckgo',
  name: 'DuckDuckGo',
  Icon: Lightbulb,
  title: () => 'DuckDuckGo',
  Body: DuckDuckGoBody,
  summary: (card: RootCard) => {
    const result = (card.data as DuckDuckGoData).result;
    return result?.answer.answer ?? result?.answer.heading ?? 'Instant answers';
  },
};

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
  caption: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  answer: {
    fontSize: 30,
    letterSpacing: -0.5,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 12,
  },
  summaryText: {
    flex: 1,
    gap: 4,
  },
  heading: {
    fontSize: 18,
  },
  abstract: {
    fontSize: 14,
    lineHeight: 20,
  },
  image: {
    width: 76,
    height: 76,
    borderRadius: 12,
  },
  related: {
    gap: 8,
  },
  topic: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topicText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  small: {
    fontSize: 12,
    lineHeight: 17,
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
