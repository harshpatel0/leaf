import * as Linking from 'expo-linking';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';

import { BACKGROUND_PHOTOGRAPHERS, CREDITS, DEMO_PHOTOGRAPHERS, TOUR_CREDITS, type Credit } from '@/consts/credits';
import { withReferral } from '@/data/unsplash';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Sheet } from '@/ui/Sheet';

/** Whose work Leaf uses: opened from the end of the tour, and from Settings → About Leaf. */
export const useCreditsStore = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

const visit = (url: string) => void Linking.openURL(url.startsWith('https://unsplash.com/') ? withReferral(url) : url);

/** One credit: tap it for the work, or its licence for that. */
export function CreditRow({ credit }: { credit: Credit }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { licence } = credit;
  return (
    <View style={styles.row}>
      <Pressable style={styles.what} onPress={() => visit(credit.url)} accessibilityRole="link">
        <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>{credit.title}</Text>
        <Text style={[styles.by, { color: colors.textMuted, fontFamily: fonts.regular }]}>{credit.by}</Text>
      </Pressable>
      {licence ? (
        <Pressable onPress={() => visit(licence.url)} hitSlop={10} accessibilityRole="link" accessibilityLabel={`Licence: ${licence.name}`}>
          <Text style={[styles.licence, { color: colors.accentText, fontFamily: fonts.medium }]}>{licence.name}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.section}>
      <Text style={[styles.heading, { color: colors.text, fontFamily: fonts.heavy }]}>{title}</Text>
      {children}
    </View>
  );
}

export function CreditsSheet() {
  const open = useCreditsStore((state) => state.open);
  const setOpen = useCreditsStore((state) => state.setOpen);
  const colors = useColors();
  const fonts = useFontFamily();
  const words = [styles.names, { color: colors.textMuted, fontFamily: fonts.regular }];

  return (
    <Sheet visible={open} onClose={() => setOpen(false)} title="Credits">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <Section title="In the tour">
          {TOUR_CREDITS.map((credit) => (
            <CreditRow key={credit.title} credit={credit} />
          ))}
        </Section>
        <Section title="Photos in the demos">
          <Text style={words}>
            {DEMO_PHOTOGRAPHERS.map((person, i) => (
              <Text key={person.name}>
                {i > 0 ? ', ' : ''}
                <Text style={{ color: colors.text }} onPress={() => visit(person.url)}>
                  {person.name}
                </Text>
              </Text>
            ))}
            {', all on Unsplash.'}
          </Text>
        </Section>
        <Section title="Backgrounds">
          <Text style={words}>{`${BACKGROUND_PHOTOGRAPHERS.join(', ')}, all on Unsplash.`}</Text>
        </Section>
        {CREDITS.map((group) => (
          <Section key={group.title} title={group.title}>
            {group.items.map((credit) => (
              <CreditRow key={credit.title} credit={credit} />
            ))}
          </Section>
        ))}
        <Text style={words}>App names and logos belong to their owners.</Text>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 20, paddingBottom: 12, gap: 28 },
  section: { gap: 14 },
  heading: { fontSize: 20, letterSpacing: -0.3 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  what: { flex: 1, gap: 2 },
  title: { fontSize: 16 },
  by: { fontSize: 14, lineHeight: 19 },
  licence: { fontSize: 13, lineHeight: 21 },
  names: { fontSize: 14, lineHeight: 22 },
});
