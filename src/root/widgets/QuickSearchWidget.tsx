import * as Linking from 'expo-linking';
import { ChevronRight, Search } from 'lucide-react-native';
import { GoogleLogo, YoutubeLogo } from 'phosphor-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import type { RootCard, WidgetType } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { formatAgo } from '@/utils/formatTime';
import { Surface } from '@/ui/Surface';

interface Recent {
  q: string;
  at: number;
}

interface QuickSearchData {
  recent?: Recent[];
  /** Keep recent searches on the card. On by default; stored only on this phone. */
  remember?: boolean;
}

const MAX_RECENT = 5;
const COLLAPSED_RECENT = 1;

interface Engine {
  type: Extract<WidgetType, 'google' | 'youtube'>;
  name: string;
  title: string;
  placeholder: string;
  Icon: WidgetDefinition['Icon'];
  url: (query: string) => string;
}

/**
 * Type-and-go search card (Ratio's "Google search"): a field, plus recent
 * queries to rerun. Searches open in the engine's app / browser.
 */
function makeQuickSearch(engine: Engine): WidgetDefinition {
  function Body({ card, expanded, header, update }: WidgetBodyProps) {
    const data = card.data as QuickSearchData;
    const recent = data.recent ?? [];
    const remember = data.remember !== false;
    const colors = useColors();
    const fonts = useFontFamily();
    const now = useNow();
    const [query, setQuery] = useState('');

    const run = (raw: string) => {
      const q = raw.trim();
      if (!q) return;
      if (remember) {
        update({ recent: [{ q, at: Date.now() }, ...recent.filter((r) => r.q !== q)].slice(0, MAX_RECENT) });
      }
      setQuery('');
      void Linking.openURL(engine.url(q));
    };

    const shown = expanded ? recent : recent.slice(0, COLLAPSED_RECENT);

    return (
      <View style={styles.gap}>
        {header}
        {expanded ? (
          <Surface material="inset" radius={22} style={styles.field}>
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
          </Surface>
        ) : null}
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
        <SettingRow label="Remember searches">
          <Switch
            value={remember}
            onValueChange={(on) => update(on ? { remember: true } : { remember: false, recent: [] })}
            trackColor={{ false: colors.borderStrong, true: colors.accent }}
            thumbColor={remember ? colors.accentInk : colors.text}
          />
        </SettingRow>
        <SettingRow label="Clear history">
          <SmallButton disabled={(data.recent ?? []).length === 0} onPress={() => update({ recent: [] })}>
            <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Clear</Text>
          </SmallButton>
        </SettingRow>
      </>
    );
  }

  return {
    type: engine.type,
    name: engine.name,
    Icon: engine.Icon,
    title: () => engine.title,
    Body,
    Settings,
    summary: (card: RootCard) => {
      const last = (card.data as QuickSearchData).recent?.[0];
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
  url: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`,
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
