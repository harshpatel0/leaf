import { BookA, Search, Shuffle, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { pickWord, searchPack, type DictionaryHit } from '@/native/dictionary';
import { Chip, ChipRow, SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { PackManager } from '@/root/widgets/dictionary/PackManager';
import { labelOf, LANGUAGES, refreshPacks, usePackStore } from '@/root/widgets/dictionary/packs';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

interface DictionaryData {
  /** The language being looked in (kaikki's name: "Swahili"); missing: the first one downloaded. */
  lang?: string;
  /** Explicit (vulgar, offensive) words may come up as the word of the day. Off unless asked for. They're always found by searching. */
  explicitWotd?: boolean;
  /** Bumped by "another word" so the word of the day changes. */
  nudge?: number;
  /** A word asked for from the command line or Leaf Assistant: searched when the card shows it, then cleared. */
  pending?: string;
}

const DAY_MS = 86_400_000;

/** The language to look in: the card's, if it's still downloaded, else the first that is. */
function activeLang(data: DictionaryData, installed: string[]): string | null {
  return data.lang && installed.includes(data.lang) ? data.lang : (installed[0] ?? null);
}

/** One word with what it means: the word big, how it's said, then the sense (and the other senses fainter). */
function HitRow({ hit, roman, reveal = true, onReveal }: { hit: DictionaryHit; roman: boolean; reveal?: boolean; onReveal?: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const say = [hit.roman && roman ? hit.roman : '', hit.ipa].filter(Boolean).join(GAP);
  return (
    <Pressable onPress={onReveal} disabled={!onReveal || reveal} style={styles.hit}>
      <View style={styles.hitHead}>
        <Text style={[styles.word, { color: colors.accent, fontFamily: fonts.heavy }]}>{hit.word}</Text>
        {hit.pos ? (
          <Surface material="inset" radius={7} style={styles.pos}>
            <Text style={[styles.posText, { color: colors.textMuted, fontFamily: fonts.bold }]}>{hit.pos.toUpperCase()}</Text>
          </Surface>
        ) : null}
      </View>
      {say ? <Text style={[styles.say, { color: colors.textMuted, fontFamily: fonts.medium }]}>{say}</Text> : null}
      {reveal ? (
        <>
          <Text style={[styles.gloss, { color: colors.text, fontFamily: fonts.medium }]}>{hit.gloss}</Text>
          {hit.more.map((m, i) => (
            <Text key={i} style={[styles.more, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={2}>
              {`${i + 2}. ${m}`}
            </Text>
          ))}
        </>
      ) : (
        <Text style={[styles.tap, { color: colors.textFaint, fontFamily: fonts.medium }]}>Tap to see what it means</Text>
      )}
    </Pressable>
  );
}

/** Today's word for a card: the same all day (the card's `nudge` picks another), never explicit unless the card allows it. */
function useWordOfDay(data: DictionaryData, lang: string | null): DictionaryHit | null {
  const now = useNow();
  const day = Math.floor((now - new Date(now).getTimezoneOffset() * 60_000) / DAY_MS);
  const nudge = data.nudge ?? 0;
  const explicitOk = data.explicitWotd === true;
  const [word, setWord] = useState<DictionaryHit | null>(null);
  useEffect(() => {
    if (!lang) return;
    let cancelled = false;
    void pickWord(lang, day * 31 + nudge, explicitOk).then((found) => {
      if (!cancelled) setWord(found);
    });
    return () => {
      cancelled = true;
    };
  }, [lang, day, nudge, explicitOk]);
  return lang ? word : null;
}

/** Pinned to Tiles: today's word with what it means; tap for another. */
function DictionaryPinned({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const data = card.data as DictionaryData;
  const colors = useColors();
  const fonts = useFontFamily();
  const slim = useUiStore((s) => s.slimPinned);
  const packs = usePackStore((s) => s.packs);
  useEffect(() => {
    void refreshPacks();
  }, []);
  const lang = activeLang(data, packs.map((p) => p.language));
  const word = useWordOfDay(data, lang);
  const say = word ? [LANGUAGES.find((l) => l.name === lang)?.roman ? word.roman : '', word.ipa].filter(Boolean).join(GAP) : '';
  return (
    <Surface radius={slim ? 14 : 18} style={[styles.pinned, slim && styles.pinnedSlim]}>
      <Pressable
        style={styles.pinnedMain}
        onPress={() => {
          if (!word) return;
          haptics.step();
          update({ nudge: (data.nudge ?? 0) + 1 });
        }}
      >
        <BookA size={slim ? 14 : 16} color={colors.accent} />
        {word && lang ? (
          slim ? (
            <Text style={[styles.pinnedText, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
              <Text style={{ color: colors.accent, fontFamily: fonts.heavy }}>{`${word.word}  `}</Text>
              {word.gloss}
            </Text>
          ) : (
            <View style={styles.pinnedText}>
              <Text style={[styles.pinnedWord, { color: colors.accent, fontFamily: fonts.heavy }]} numberOfLines={1}>
                {word.word}
                <Text style={{ color: colors.textFaint, fontFamily: fonts.medium }}>{`  ${say || labelOf(lang)}`}</Text>
              </Text>
              <Text style={[styles.pinnedGloss, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={2}>
                {word.gloss}
              </Text>
            </View>
          )
        ) : (
          <Text style={[styles.pinnedText, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
            {lang ? 'Finding a word…' : 'Download a language to start'}
          </Text>
        )}
        {word ? <Shuffle size={15} color={colors.textFaint} /> : null}
      </Pressable>
    </Surface>
  );
}

function DictionaryBody({ card, expanded, fullscreen, header, update, toggleExpanded }: WidgetBodyProps) {
  const data = card.data as DictionaryData;
  const colors = useColors();
  const fonts = useFontFamily();
  const packs = usePackStore((s) => s.packs);
  const installed = packs.map((p) => p.language);
  const lang = activeLang(data, installed);
  const roman = !!LANGUAGES.find((l) => l.name === lang)?.roman;
  const open = expanded || fullscreen;
  const nudge = data.nudge ?? 0;
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<DictionaryHit[] | null>(null);
  const word = useWordOfDay(data, lang);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    void refreshPacks();
  }, []);

  // Asked for from outside (the command line, the assistant): it goes in the search box and the card opens to show it.
  const pending = data.pending;
  useEffect(() => {
    if (pending === undefined) return;
    if (pending) {
      setQuery(pending);
      if (!expanded && !fullscreen) toggleExpanded();
    }
    update({ pending: undefined });
    // Once per request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  // A new word (another day, or asked for) is covered again.
  useEffect(() => {
    setRevealed(false);
  }, [word]);

  // Searching as you type, a beat after the last key.
  useEffect(() => {
    const q = query.trim();
    if (!lang || !q) {
      setHits(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchPack(lang, q, 40).then((found) => {
        if (!cancelled) setHits(found);
      });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lang, query]);

  if (!lang) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Download a language to start - it then works completely offline. Look up any English word and see every sense of it, or any word in the language.
        </Text>
        <PackManager />
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      {header}
      {installed.length > 1 ? (
        <View style={styles.langs}>
          {installed.map((name) => (
            <Chip key={name} label={labelOf(name)} selected={name === lang} onPress={() => update({ lang: name })} />
          ))}
        </View>
      ) : null}

      {word ? (
        <View style={styles.wotd}>
          <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]}>{`WORD OF THE DAY${GAP}${labelOf(lang).toUpperCase()}`}</Text>
          <HitRow hit={word} roman={roman} reveal={revealed || open} onReveal={() => { haptics.step(); setRevealed(true); }} />
          {open ? (
            <View style={styles.actions}>
              <SmallButton onPress={() => update({ nudge: nudge + 1 })}>
                <View style={styles.buttonRow}>
                  <Shuffle size={14} color={colors.text} />
                  <Text style={[styles.buttonText, { color: colors.text, fontFamily: fonts.medium }]}>Another word</Text>
                </View>
              </SmallButton>
            </View>
          ) : null}
        </View>
      ) : null}

      {open ? (
        <>
          <Surface material="inset" radius={22} style={styles.search}>
            <Search size={16} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              placeholder={`An English word, or one in ${labelOf(lang)}`}
              placeholderTextColor={colors.textFaint}
              style={[styles.searchInput, { color: colors.text, fontFamily: fonts.regular }]}
            />
            {query ? (
              <Pressable hitSlop={8} onPress={() => setQuery('')}>
                <X size={16} color={colors.textFaint} />
              </Pressable>
            ) : null}
          </Surface>
          {hits && hits.length === 0 ? (
            <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>{`Nothing in ${labelOf(lang)} for “${query.trim()}”.`}</Text>
          ) : null}
          {hits && hits.length > 0 ? (
            <View style={styles.results}>
              <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]}>
                {`${hits.length}${hits.length >= 40 ? '+' : ''} ${hits.length === 1 ? 'MEANING' : 'MEANINGS'}, EACH SENSE APART`}
              </Text>
              {hits.map((hit, i) => (
                <View key={`${hit.word}-${hit.pos}-${i}`} style={[styles.resultRow, { borderTopColor: colors.border }]}>
                  <HitRow hit={hit} roman={roman} />
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function DictionarySettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as DictionaryData;
  const colors = useColors();
  const fonts = useFontFamily();
  const packs = usePackStore((s) => s.packs);
  return (
    <>
      {packs.length > 1 ? (
        <ChipRow label="Looking in">
          {packs.map((p) => (
            <Chip key={p.language} label={labelOf(p.language)} selected={activeLang(data, packs.map((x) => x.language)) === p.language} onPress={() => update({ lang: p.language })} />
          ))}
        </ChipRow>
      ) : null}
      <SettingRow label="Explicit words in Word of the day">
        <SmallButton selected={data.explicitWotd === true} onPress={() => update({ explicitWotd: data.explicitWotd !== true })}>
          <Text style={[styles.buttonText, { color: data.explicitWotd === true ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
            {data.explicitWotd === true ? 'On' : 'Off'}
          </Text>
        </SmallButton>
      </SettingRow>
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Vulgar and offensive words are always found when you search for them (their meaning says so). They only come up as the word of the day when this is on.
      </Text>
      <PackManager />
    </>
  );
}

export const dictionaryWidget: WidgetDefinition = {
  type: 'dictionary',
  name: 'Dictionary',
  Icon: BookA,
  title: () => 'Dictionary',
  Body: DictionaryBody,
  Settings: DictionarySettings,
  Pinned: DictionaryPinned,
  summary: (card: RootCard) => {
    const data = card.data as DictionaryData;
    const packs = usePackStore.getState().packs.map((p) => p.language);
    const lang = activeLang(data, packs);
    return lang ? `${labelOf(lang)} dictionary, offline` : 'Download a language to start';
  },
};

const styles = StyleSheet.create({
  gap: { gap: 12 },
  langs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  wotd: { gap: 6 },
  caption: { fontSize: 10, letterSpacing: 0.8 },
  hit: { gap: 3 },
  hitHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  word: { fontSize: 24, letterSpacing: -0.3 },
  pos: { paddingHorizontal: 7, paddingVertical: 2 },
  posText: { fontSize: 9, letterSpacing: 0.6 },
  say: { fontSize: 13 },
  gloss: { fontSize: 15, lineHeight: 21 },
  more: { fontSize: 12, lineHeight: 17 },
  tap: { fontSize: 12 },
  actions: { flexDirection: 'row', gap: 8 },
  buttonRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  buttonText: { fontSize: 13 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, paddingHorizontal: 16 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 0 },
  results: { gap: 6 },
  resultRow: { paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  note: { fontSize: 13, lineHeight: 18 },
  pinned: { paddingHorizontal: 12, paddingVertical: 9, marginHorizontal: 4 },
  pinnedSlim: { paddingVertical: 7 },
  pinnedMain: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pinnedText: { flex: 1, fontSize: 12 },
  pinnedWord: { fontSize: 16 },
  pinnedGloss: { fontSize: 12, lineHeight: 16 },
  hint: { fontSize: 11, lineHeight: 16 },
});
