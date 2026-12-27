import * as Application from 'expo-application';
import { create } from 'zustand';

import { useAssistantStore } from '@/assistant/store';
import { useSuperchargeSheet } from '@/assistant/SuperchargeSheet';
import { useExploreSettings } from '@/components/ExploreSettingsSheet';
import { ReleaseList } from '@/components/ReleaseList';
import { useTourSheet } from '@/components/TourSheet';
import { CHANGELOG } from '@/consts/changelog';
import { useUiStore } from '@/data/uiStore';
import { Sheet } from '@/ui/Sheet';
import { useUpdateStore } from '@/updates/store';

/** The What's new sheet: opened from Settings, and from At a Glance after an update. */
export const useChangelogStore = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/** The first Leaf with a tour. */
const TOUR_SINCE = 2;

/**
 * Called once at start: after an update (the version has changed since it was last seen) At a Glance says so, and leads to What's new.
 * Coming from before 1.5 or 2.0.0, a tour that leads there is offered once instead. A first install is left to onboarding, which has just told you what Leaf is.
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
    else useUpdateStore.setState({ have: { version, at: Date.now() } });
  }, 900);
}

export function ChangelogSheet() {
  const open = useChangelogStore((state) => state.open);
  const setOpen = useChangelogStore((state) => state.setOpen);

  return (
    <Sheet visible={open} onClose={() => setOpen(false)} title="What’s new">
      <ReleaseList releases={CHANGELOG} current={Application.nativeApplicationVersion} />
    </Sheet>
  );
}
