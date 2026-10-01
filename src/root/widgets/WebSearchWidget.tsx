import * as Linking from 'expo-linking';
import { Check, ChevronRight, Globe, Search } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { useConnectionsStore } from '@/data/connectionsStore';
import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { ConnectionsRow, SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { PROVIDERS, searchUrl, searchWeb, type Provider, type WebResult } from '@/root/widgets/websearch/api';
import { Surface } from '@/ui/Surface';
import { formatAgo } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';
import { useNow } from '@/hooks/useNow';

interface Recent {
  q: string;
  at: number;
}

interface WebSearchData {
  /** Who answers: the one you picked, else whichever has a key. */
  provider?: Provider;
  recent?: Recent[];
  remember?: boolean;
  results?: { q: string; provider: Provider; items: WebResult[]; at: number };
  /** Something to search as soon as the card is on screen (from the Leaf command line). */
  pending?: string;
}

const MAX_RECENT = 5;
const COLLAPSED_RESULTS = 3;

/** The provider to use: your pick if it has a key, else the other if that has one, else your pick (or Tavily, whose free searches renew monthly). */
function activeProvider(data: WebSearchData, keys: Partial<Record<Provider, string>>): Provider {
  const pick = data.provider ?? 'tavily';
  if (keys[pick]) return pick;
  const other = PROVIDERS.find((p) => p.id !== pick && keys[p.id]);
  return other?.id ?? pick;
}

/**
 * Web search: type a query, get real web results (title, site, snippet) in the card. Runs on
 * Serper (Google's results) or Tavily - a key for either, from Settings → Connections. Without
 * one, a search just opens in the browser.
 */
function WebSearchBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as WebSearchData;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const serperKey = useConnectionsStore((state) => state.keys.serper);
  const tavilyKey = useConnectionsStore((state) => state.keys.tavily);
  const keys = { serper: serperKey, tavily: tavilyKey };
  const provider = activeProvider(data, keys);
  const key = keys[provider];
  const providerName = PROVIDERS.find((p) => p.id === provider)?.name ?? '';
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asking = useRef(false);
  const remember = data.remember !== false;
  const recent = data.recent ?? [];
  const open = expanded || fullscreen;

  const run = (raw: string) => {
    const q = raw.trim();
    if (!q || asking.current) return;
    const nextRecent = remember ? [{ q, at: Date.now() }, ...recent.filter((r) => r.q !== q)].slice(0, MAX_RECENT) : recent;
    setQuery('');
    if (!key) {
      if (remember) update({ recent: nextRecent });
      void Linking.openURL(searchUrl(q));
      return;
    }
    asking.current = true;
    setBusy(true);
    setError(null);
    searchWeb(provider, key, q)
      .then((items) => update({ recent: nextRecent, results: { q, provider, items, at: Date.now() } }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : `${providerName} didn’t answer`))
      .finally(() => {
        asking.current = false;
        setBusy(false);
      });
  };

  // A search handed over by the command line.
  const pending = data.pending;
  useEffect(() => {
    if (!pending) return;
    update({ pending: undefined });
    run(pending);
    // `update` and `run` are recreated every render; the pending search drives this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  const results = key ? data.results : undefined;
  const shownResults = results ? (fullscreen ? results.items : expanded ? results.items.slice(0, 6) : results.items.slice(0, COLLAPSED_RESULTS)) : [];
  const shownRecent = expanded || fullscreen ? recent : recent.slice(0, results ? 0 : 1);

  return (
    <View style={styles.gap}>
      {header}

      {open ? (
        <Surface material="card" radius={22} style={styles.field}>
          <Search size={16} color={colors.textFaint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => run(query)}
            returnKeyType="search"
            placeholder="Search the web"
            placeholderTextColor={colors.textFaint}
            style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
          />
          {busy ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
        </Surface>
      ) : null}

      {error ? <Text style={[styles.small, { color: colors.danger, fontFamily: fonts.medium }]}>{error}</Text> : null}

      {results && shownResults.length > 0 ? (
        <View style={styles.gap}>
          <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]} numberOfLines={1}>
            {`RESULTS FOR “${results.q.toUpperCase()}”`}
          </Text>
          {shownResults.map((item) => (
            <Pressable
              key={item.url}
              style={styles.result}
              onPress={() => {
                haptics.select();
                void Linking.openURL(item.url);
              }}
            >
              <Text style={[styles.host, { color: colors.accent, fontFamily: fonts.semibold }]} numberOfLines={1}>
                {item.host}
              </Text>
              <Text style={[styles.title, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={2}>
                {item.title}
              </Text>
              {item.snippet && open ? (
                <Text style={[styles.snippet, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={fullscreen ? 4 : 2}>
                  {item.snippet}
                </Text>
              ) : null}
            </Pressable>
          ))}
          <Pressable style={styles.seeAll} onPress={() => void Linking.openURL(searchUrl(results.q))}>
            <Search size={14} color={colors.accent} />
            <Text style={[styles.seeAllLabel, { color: colors.accent, fontFamily: fonts.semibold }]}>Search the web for this</Text>
          </Pressable>
          <Text style={[styles.credit, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            Results by {PROVIDERS.find((p) => p.id === results.provider)?.name}
          </Text>
        </View>
      ) : null}

      {shownRecent.map((item) => (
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
            <Text style={[styles.small, { color: colors.textFaint, fontFamily: fonts.medium }]}>{formatAgo(item.at, now)}</Text>
          </View>
          <ChevronRight size={20} color={colors.text} />
        </Pressable>
      ))}

      {!open && recent.length === 0 && !results ? (
        <Text style={[styles.small, { color: colors.textFaint, fontFamily: fonts.regular }]}>Tap the title to search</Text>
      ) : null}
      {open && !key ? (
        <Text style={[styles.small, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Searches open in your browser. Add a Serper or Tavily key in this card’s settings (Connections) to see results right here.
        </Text>
      ) : null}
    </View>
  );
}

function WebSearchSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as WebSearchData;
  const colors = useColors();
  const fonts = useFontFamily();
  const serperKey = useConnectionsStore((state) => state.keys.serper);
  const tavilyKey = useConnectionsStore((state) => state.keys.tavily);
  const keys = { serper: serperKey, tavily: tavilyKey };
  const current = activeProvider(data, keys);
  const remember = data.remember !== false;
  return (
    <>
      <ConnectionsRow services={['serper', 'tavily']} />
      <SettingRow label="Provider">
        {PROVIDERS.map((p) => (
          <SmallButton key={p.id} selected={current === p.id} onPress={() => update({ provider: p.id })}>
            <View style={styles.providerInner}>
              {keys[p.id] ? <Check size={13} color={current === p.id ? colors.accentInk : colors.accent} /> : null}
              <Text style={[styles.buttonLabel, { color: current === p.id ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{p.name}</Text>
            </View>
          </SmallButton>
        ))}
      </SettingRow>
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

export const webSearchWidget: WidgetDefinition = {
  type: 'websearch',
  name: 'Web search',
  Icon: Globe,
  title: () => 'Web search',
  Body: WebSearchBody,
  Settings: WebSearchSettings,
  summary: (card: RootCard) => {
    const last = (card.data as WebSearchData).recent?.[0];
    return last ? `Last: “${last.q}”` : 'Search the web';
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
  result: {
    gap: 2,
  },
  host: {
    fontSize: 12,
  },
  title: {
    fontSize: 15,
    lineHeight: 20,
  },
  snippet: {
    fontSize: 13,
    lineHeight: 18,
  },
  seeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  seeAllLabel: {
    fontSize: 13,
  },
  credit: {
    fontSize: 10,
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
  small: {
    fontSize: 12,
    lineHeight: 17,
  },
  providerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  buttonLabel: {
    fontSize: 13,
  },
});
