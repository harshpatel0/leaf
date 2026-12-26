import * as Application from 'expo-application';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';

import { useAssistantStore } from '@/assistant/store';
import { useSuperchargeSheet } from '@/assistant/SuperchargeSheet';
import { useExploreSettings } from '@/components/ExploreSettingsSheet';
import { useTourSheet } from '@/components/TourSheet';
import { CHANGELOG, type ChangeKind } from '@/consts/changelog';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Sheet } from '@/ui/Sheet';

/** The What's new sheet: opened from Settings, and once after an update. */
export const useChangelogStore = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/** The first Leaf with a tour. */
const TOUR_SINCE = 2;

/**
 * Called once at start: after an update (the version has changed since it was last seen) the What's new
 * sheet opens by itself (after the one-time settings tour, on 1.5). Coming from before 2.0.0, it recommends the tour instead, which leads to it. A first install is left to onboarding, which has just told you what Leaf is.
 */
export function showChangelogAfterUpdate(): void {
  const version = Application.nativeApplicationVersion;
  const ui = useUiStore.getState();
  if (!version || ui.lastSeenVersion === version) return;
  const before = Number.parseInt(ui.lastSeenVersion ?? '0', 10);
  ui.setLastSeenVersion(version);
  if (!ui.onboarded) {
    // A first install has no older Leaf to be shown the changes from: its next update goes straight to What's new.
    ui.setSettingsTourSeen(true);
    return;
  }
  if (before < TOUR_SINCE) {
    // The tour covers what the one of settings would.
    ui.setSettingsTourSeen(true);
    setTimeout(() => useTourSheet.getState().setOpen(true), 900);
    return;
  }
  // The first launch of 1.5 from an older Leaf: the tour of settings (with a way on to What's new) comes first.
  const tour = !ui.settingsTourSeen;
  // Someone already using Leaf Assistant is offered its two new tricks (once), before What's new.
  const assistant = useAssistantStore.getState();
  const supercharge = assistant.enabled && !assistant.superchargeSeen;
  setTimeout(() => {
    if (tour) useExploreSettings.getState().setOpen(true);
    else if (supercharge) useSuperchargeSheet.getState().setOpen(true);
    else useChangelogStore.getState().setOpen(true);
  }, 900);
}

const KIND_LABEL: Record<ChangeKind, string> = { new: 'NEW', improved: 'BETTER', fixed: 'FIXED', removed: 'GONE' };

export function ChangelogSheet() {
  const open = useChangelogStore((state) => state.open);
  const setOpen = useChangelogStore((state) => state.setOpen);
  const colors = useColors();
  const fonts = useFontFamily();
  const current = Application.nativeApplicationVersion;

  return (
    <Sheet visible={open} onClose={() => setOpen(false)} title="What’s new">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        {CHANGELOG.map((release) => (
          <View key={release.version} style={styles.release}>
            <View style={styles.versionRow}>
              <Text style={[styles.version, { color: colors.text, fontFamily: fonts.heavy }]}>{release.version}</Text>
              {release.version === current ? (
                <Text style={[styles.current, { color: colors.accentInk, backgroundColor: colors.accent, fontFamily: fonts.bold }]}>
                  YOU HAVE THIS
                </Text>
              ) : null}
              <Text style={[styles.date, { color: colors.textFaint, fontFamily: fonts.regular }]}>{release.date}</Text>
            </View>
            {release.changes.map((change) => (
              <View key={change.text} style={styles.change}>
                <Text
                  style={[
                    styles.kind,
                    { color: change.kind === 'new' ? colors.accentText : change.kind === 'removed' ? colors.danger : colors.textFaint, fontFamily: fonts.bold },
                  ]}
                >
                  {KIND_LABEL[change.kind]}
                </Text>
                <Text style={[styles.text, { color: colors.text, fontFamily: fonts.regular }]}>{change.text}</Text>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 22,
  },
  release: {
    gap: 10,
  },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  version: {
    fontSize: 24,
    letterSpacing: -0.4,
  },
  current: {
    fontSize: 10,
    letterSpacing: 0.6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
  },
  date: {
    marginLeft: 'auto',
    fontSize: 12,
  },
  change: {
    flexDirection: 'row',
    gap: 12,
  },
  kind: {
    width: 50,
    fontSize: 10,
    letterSpacing: 0.6,
    paddingTop: 4,
  },
  text: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
});
