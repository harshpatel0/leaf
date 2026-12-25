import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SuperchargeOptions } from '@/assistant/SuperchargeOptions';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

const ASK = [
  '“When’s my next train?”',
  '“What’s on my shopping list?”',
  '“Is there traffic?”',
  '“What’s the weather in Perth?”',
  '“What time is it in Tokyo?”',
  '“What’s playing?”',
];

const DO = [
  '“Set a timer for 5 minutes”',
  '“Add milk to my shopping list”',
  '“Tick off milk”',
  '“Remind me to call mum at 5pm”',
  '“Open my notes”',
  '“Switch to the light theme”',
];

const PAGES = ['Ask', 'Do', 'Supercharge'] as const;

/**
 * A three-page walkthrough of Leaf Assistant, a card in the first-run setup (the assistant has just been switched on): what to ask,
 * what it can do for you, and the two ways to supercharge it (the embedding model, and searching DuckDuckGo and Wikipedia).
 */
export function AssistantTour() {
  const colors = useColors();
  const fonts = useFontFamily();
  const [page, setPage] = useState(0);
  const go = (to: number) => {
    haptics.step();
    setPage(Math.min(PAGES.length - 1, Math.max(0, to)));
  };

  return (
    <Surface material="inset" radius={22} style={styles.card}>
      <View style={styles.head}>
        <Text style={[styles.label, { color: colors.accent, fontFamily: fonts.bold }]}>{`${page + 1} of ${PAGES.length}${GAP}${PAGES[page]}`}</Text>
        <View style={styles.dots}>
          {PAGES.map((name, i) => (
            <View key={name} style={[styles.dot, { backgroundColor: i === page ? colors.accent : colors.textFaint }]} />
          ))}
        </View>
      </View>

      {page === 0 ? (
        <View style={styles.body}>
          <Text style={[styles.lead, { color: colors.text, fontFamily: fonts.semibold }]}>Ask your cards a question</Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            It reads your cards and answers - or jumps to the card. Tap the sparkle in Root’s search bar. Try:
          </Text>
          {ASK.map((line) => (
            <Text key={line} style={[styles.example, { color: colors.text, fontFamily: fonts.medium }]}>{line}</Text>
          ))}
        </View>
      ) : null}

      {page === 1 ? (
        <View style={styles.body}>
          <Text style={[styles.lead, { color: colors.text, fontFamily: fonts.semibold }]}>Have it do things</Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            Timers, tasks, reminders, notes, themes, switching cards on and off. Try:
          </Text>
          {DO.map((line) => (
            <Text key={line} style={[styles.example, { color: colors.text, fontFamily: fonts.medium }]}>{line}</Text>
          ))}
        </View>
      ) : null}

      {page === 2 ? (
        <View style={styles.body}>
          <Text style={[styles.lead, { color: colors.text, fontFamily: fonts.semibold }]}>Supercharge it</Text>
          <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            Both are optional, and both are in Settings → Leaf Assistant any time.
          </Text>
          <SuperchargeOptions />
        </View>
      ) : null}

      <View style={styles.nav}>
        <Pressable onPress={() => go(page - 1)} disabled={page === 0} hitSlop={10} style={[styles.navButton, page === 0 && styles.hidden]}>
          <ChevronLeft size={18} color={colors.textMuted} />
          <Text style={[styles.navLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Back</Text>
        </Pressable>
        <Pressable onPress={() => go(page + 1)} disabled={page === PAGES.length - 1} hitSlop={10} style={[styles.navButton, page === PAGES.length - 1 && styles.hidden]}>
          <Text style={[styles.navLabel, { color: colors.accent, fontFamily: fonts.bold }]}>Next</Text>
          <ChevronRight size={18} color={colors.accent} />
        </Pressable>
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12, letterSpacing: 0.4, textTransform: 'uppercase' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  body: { gap: 8 },
  lead: { fontSize: 17 },
  sub: { fontSize: 13.5, lineHeight: 19 },
  example: { fontSize: 14.5, lineHeight: 21 },
  nav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4 },
  navButton: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  navLabel: { fontSize: 14 },
  hidden: { opacity: 0 },
});
