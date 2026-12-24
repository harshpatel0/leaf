import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Globe, KeyRound, Search } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useServiceKey } from '@/data/connectionsStore';
import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { ConnectionsRow } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';
import { FREE_SEARCHES, hostOf, searchWeb, usedThisMonth, useSearchUsage, type WebHit } from '@/root/widgets/websearch/api';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

interface WebSearchData {
  /** The last search and the pages it found. */
  result?: { q: string; hits: WebHit[]; at: number };
  /** Something to search as soon as the card is on screen (from the Leaf command line). */
  pending?: string;
}

/**
 * Web Search: a real search engine in the card (Tavily - a free key, 1,000 searches a month). Each result is a page's own
 * snippet, never a written answer; tap one to open the page. Leaf Assistant uses the same key to look things up.
 */
function WebSearchBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as WebSearchData;
  const colors = useColors();
  const fonts = useFontFamily();
  const key = useServiceKey('tavily');
  const used = useSearchUsage(usedThisMonth);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asking = useRef(false);
  const open = expanded || fullscreen;

  const ask = (raw: string) => {
    const q = raw.trim();
    if (!q || asking.current || !key) return;
    asking.current = true;
    setBusy(true);
    setError(null);
    setQuery('');
    searchWeb(q, key, fullscreen ? 8 : 5)
      .then((hits) => update({ result: { q, hits, at: Date.now() } }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'The search didn’t answer'))
      .finally(() => {
        asking.current = false;
        setBusy(false);
      });
  };

  // A search handed over by the command line.
  const pending = data.pending;
  useEffect(() => {
    // One at a time: a search that arrives during another waits its turn.
    if (!pending || !key || busy) return;
    update({ pending: undefined });
    ask(pending);
    // `update` and `ask` are recreated every render; the pending search drives this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, key, busy]);

  const result = data.result;
  const shown = result?.hits.slice(0, fullscreen ? 8 : expanded ? 5 : 1) ?? [];

  return (
    <View style={styles.gap}>
      {header}

      {!key ? (
        <View style={styles.gap}>
          <Text style={[styles.small, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            Searches the whole web. It needs a free Tavily key - no card, 1,000 searches a month.
          </Text>
          {open ? (
            <PressableSurface material="accent" radius={20} style={styles.button} onPress={() => router.push({ pathname: '/settings', params: { open: 'connections' } })}>
              <KeyRound size={15} color={colors.accentInk} />
              <Text style={[styles.buttonLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Add the key</Text>
            </PressableSurface>
          ) : null}
        </View>
      ) : null}

      {key && open ? (
        <Surface material="card" radius={22} style={styles.field}>
          <Search size={16} color={colors.textFaint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => ask(query)}
            returnKeyType="search"
            placeholder="Search the web"
            placeholderTextColor={colors.textFaint}
            style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
          />
          {busy ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
        </Surface>
      ) : null}

      {error ? <Text style={[styles.small, { color: colors.danger, fontFamily: fonts.medium }]}>{error}</Text> : null}

      {key && !result && !open ? <Text style={[styles.small, { color: colors.textFaint, fontFamily: fonts.regular }]}>Tap the title to search</Text> : null}

      {result ? (
        <View style={styles.gap}>
          <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]} numberOfLines={1}>
            {`“${result.q.toUpperCase()}”`}
          </Text>
          {shown.length === 0 ? <Text style={[styles.small, { color: colors.textMuted, fontFamily: fonts.regular }]}>Nothing came back for that.</Text> : null}
          {shown.map((hit) => (
            <Pressable
              key={hit.url}
              style={styles.hit}
              onPress={() => {
                haptics.step();
                void Linking.openURL(hit.url);
              }}
            >
              <Text style={[styles.hitTitle, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={2}>
                {hit.title}
              </Text>
              <Text style={[styles.host, { color: colors.accentText, fontFamily: fonts.medium }]} numberOfLines={1}>
                {hostOf(hit.url)}
              </Text>
              <Text style={[styles.small, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={open ? (fullscreen ? 5 : 3) : 2}>
                {hit.snippet}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {open && key ? (
        <Text style={[styles.credit, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          {`Results from Tavily · ${used} of ${FREE_SEARCHES.toLocaleString()} free searches used this month on this phone`}
        </Text>
      ) : null}
    </View>
  );
}

function WebSearchSettings() {
  return <ConnectionsRow services={['tavily']} />;
}

export const webSearchWidget: WidgetDefinition = {
  type: 'websearch',
  name: 'Web Search',
  Icon: Globe,
  title: () => 'Web Search',
  Body: WebSearchBody,
  Settings: WebSearchSettings,
  summary: (card: RootCard) => (card.data as WebSearchData).result?.hits[0]?.title ?? 'Search the web',
};

const styles = StyleSheet.create({
  gap: { gap: 12 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 22, paddingHorizontal: 16 },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  caption: { fontSize: 10, letterSpacing: 0.8 },
  hit: { gap: 2 },
  hitTitle: { fontSize: 15, lineHeight: 20 },
  host: { fontSize: 12 },
  small: { fontSize: 12, lineHeight: 17 },
  button: { alignSelf: 'flex-start', flexDirection: 'row', gap: 8, paddingHorizontal: 18, height: 40, alignItems: 'center', justifyContent: 'center' },
  buttonLabel: { fontSize: 14 },
  credit: { fontSize: 10 },
});
