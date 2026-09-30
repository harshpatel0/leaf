import * as Application from 'expo-application';
import { usePathname } from 'expo-router';
import { useEffect } from 'react';
import { RNLauncherKitHelper } from 'react-native-launcher-kit';

import { useUiStore } from '@/data/uiStore';

/** A beat after home appears, so Android's picker doesn't cover the first look at it. */
const SHOW_DELAY_MS = 900;

/**
 * Setup's "Set Leaf as your home app" switch, honoured: the first time home is
 * on screen after setup, open Android's home-app picker (unless Leaf already
 * is the home app). Asked once - the switch stays in Settings.
 */
export function HomeAppPrompt() {
  const pending = useUiStore((state) => state.homePromptPending);
  // Only with home itself showing - not while setup is replayed on top of it.
  const atHome = usePathname() === '/';

  useEffect(() => {
    if (!pending || !atHome) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const ui = useUiStore.getState();
      try {
        const current = await RNLauncherKitHelper.getDefaultLauncherPackageName();
        if (cancelled) return;
        ui.setIsHomeApp(current === Application.applicationId);
        // Settled either way: asked once.
        ui.setHomePromptPending(false);
        if (current === Application.applicationId) return;
        await RNLauncherKitHelper.requestDefaultLauncher();
        const after = await RNLauncherKitHelper.getDefaultLauncherPackageName();
        ui.setIsHomeApp(after === Application.applicationId);
      } catch {
        ui.setHomePromptPending(false);
      }
    }, SHOW_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pending, atHome]);

  return null;
}
