import { router } from 'expo-router';
import { Power, Sparkles } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';

import { useAssistantNote } from '@/assistant/AssistantSheet';
import { useAssistantSheet, useAssistantStore } from '@/assistant/store';
import { useChangelogStore } from '@/components/ChangelogSheet';
import type { WidgetType } from '@/data/rootStore';
import { useRootSheetStore } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { WIDGETS } from '@/root/registry';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { Toggle } from '@/ui/Toggle';

/** The "explore settings" prompt: opened once after the update to 1.5 (see showChangelogAfterUpdate). */
export const useExploreSettings = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/** Cards that changed most since 1.3, for someone coming from it. */
const BETTER: { type: WidgetType; text: string }[] = [
  { type: 'gps', text: 'Turn-by-turn navigation: tap Go, pick a route, and it guides you with live traffic, speed limits and spoken directions. A map that turns to your heading, and nearby flights.' },
  { type: 'commute', text: 'Live Transperth times blended with the downloaded timetable, journeys in groups (“To work”), live notifications, and maps where trains and buses glide.' },
  { type: 'notes', text: 'Markdown as you type, a formatting toolbar, export to a file or PDF, and pages.' },
  { type: 'media', text: 'Synced lyrics that follow the song, and a Genius overview of it.' },
  { type: 'todo', text: 'Tasks can have a time and ring as a notification, even with Leaf closed - Reminders now live on To do as a page.' },
];

/**
 * Shown once after updating to 1.5 from an older Leaf (assumed to be 1.3.x): a short tour of the settings
 * worth a look - Leaf Assistant, switching cards off, and the cards that changed the most.
 */
export function ExploreSettingsSheet() {
  const open = useExploreSettings((s) => s.open);
  const colors = useColors();
  const fonts = useFontFamily();
  const assistantOn = useAssistantStore((s) => s.enabled);
  const note = useAssistantNote();

  // However it's closed, it's been seen.
  const close = () => {
    useUiStore.getState().setSettingsTourSeen(true);
    useExploreSettings.getState().setOpen(false);
  };
  const then = (go: () => void) => () => {
    haptics.step();
    close();
    // After the sheet has started closing.
    setTimeout(go, 250);
  };

  return (
    <Sheet visible={open} onClose={close} title="New in Leaf 1.5">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <Text style={[styles.intro, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          A lot has changed since 1.3, and a lot of it lives in Settings. Here’s where to start.
        </Text>

        <Surface material="inset" radius={22} style={styles.feature}>
          <View style={styles.featureHead}>
            <Sparkles size={22} color={colors.accent} />
            <View style={styles.featureTitle}>
              <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>Leaf Assistant</Text>
              <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                Ask “when’s my next train?” or “what’s on my shopping list?” - it answers from your cards, or jumps to them.
              </Text>
            </View>
            <Toggle
              value={assistantOn}
              onValueChange={(on) => {
                haptics.step();
                useAssistantStore.getState().setEnabled(on);
              }}
              trackColor={{ true: colors.accent }}
              thumbColor={assistantOn ? colors.accentInk : colors.text}
            />
          </View>
          <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>{note}</Text>
          {assistantOn ? (
            <PressableSurface material="accent" radius={16} style={styles.action} onPress={then(() => useAssistantSheet.getState().show())}>
              <Text style={[styles.actionLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>Try it</Text>
            </PressableSurface>
          ) : null}
        </Surface>

        <Surface material="inset" radius={22} style={styles.feature}>
          <View style={styles.featureHead}>
            <Power size={22} color={colors.accent} />
            <View style={styles.featureTitle}>
              <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>Turn cards off</Text>
              <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                Switch off the cards you don’t use - they leave Root and stop fetching and notifying, keeping their data. A card can also switch itself off when idle (Settings → Switch idle cards off).
              </Text>
            </View>
          </View>
          <PressableSurface material="accent" radius={16} style={styles.action} onPress={then(() => useRootSheetStore.getState().setCardsOpen(true))}>
            <Text style={[styles.actionLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>Choose cards</Text>
          </PressableSurface>
        </Surface>

        <Surface material="inset" radius={22} style={styles.feature}>
          <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>New and better cards</Text>
          {BETTER.map(({ type, text }) => {
            const Icon = WIDGETS[type].Icon;
            return (
              <View key={type} style={styles.better}>
                <Icon size={18} color={colors.accent} />
                <Text style={[styles.sub, styles.betterText, { color: colors.textMuted, fontFamily: fonts.regular }]}>
                  <Text style={{ color: colors.text, fontFamily: fonts.semibold }}>{`${WIDGETS[type].name}  `}</Text>
                  {text}
                </Text>
              </View>
            );
          })}
        </Surface>

        <View style={styles.buttons}>
          <PressableSurface material="accent" radius={26} style={styles.primary} onPress={then(() => router.push('/settings'))}>
            <Text style={[styles.primaryLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>Explore settings</Text>
          </PressableSurface>
          <View style={styles.secondary}>
            <PressableSurface material="inset" radius={22} style={styles.secondaryButton} onPress={then(() => useChangelogStore.getState().setOpen(true))}>
              <Text style={[styles.secondaryLabel, { color: colors.text, fontFamily: fonts.medium }]}>Everything new</Text>
            </PressableSurface>
            <PressableSurface material="inset" radius={22} style={styles.secondaryButton} onPress={close}>
              <Text style={[styles.secondaryLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>Maybe later</Text>
            </PressableSurface>
          </View>
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 12, gap: 12 },
  intro: { fontSize: 14, lineHeight: 20, paddingHorizontal: 4 },
  feature: { padding: 18, gap: 12 },
  featureHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  featureTitle: { flex: 1, gap: 4 },
  title: { fontSize: 17 },
  sub: { fontSize: 13.5, lineHeight: 19 },
  note: { fontSize: 11.5, lineHeight: 16 },
  action: { alignSelf: 'flex-start', paddingHorizontal: 20, paddingVertical: 11 },
  actionLabel: { fontSize: 14 },
  better: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  betterText: { flex: 1 },
  buttons: { gap: 10, paddingTop: 4 },
  primary: { height: 52, alignItems: 'center', justifyContent: 'center' },
  primaryLabel: { fontSize: 16 },
  secondary: { flexDirection: 'row', gap: 10 },
  secondaryButton: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' },
  secondaryLabel: { fontSize: 14 },
});
