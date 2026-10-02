import { router } from 'expo-router';
import { create } from 'zustand';

import { isAssistantOn, useAssistantSheet } from '@/assistant/store';
import type { GestureAction } from '@/data/gestureStore';
import { useTilesStore } from '@/data/tilesStore';
import { lockScreen } from '@/native/apps';
import { haptics } from '@/utils/haptics';

/** A gesture asking for search: the bottom bar owns the search overlay and opens it when this counts up. */
export const useSearchRequest = create<{ count: number }>()(() => ({ count: 0 }));

/** Runs a swipe's job. `togglePinned` is Tiles' own (it owns the tray), so the caller hands it in. */
export function runGestureAction(action: GestureAction, togglePinned: () => void): void {
  switch (action) {
    case 'collapseDrawers':
      useTilesStore.getState().collapseOrRestoreDrawers();
      return;
    case 'togglePinned':
      togglePinned();
      return;
    case 'search':
      useSearchRequest.setState((state) => ({ count: state.count + 1 }));
      return;
    case 'assistant':
      // Assistant switched off: the nearest thing is search.
      if (isAssistantOn()) useAssistantSheet.getState().show();
      else useSearchRequest.setState((state) => ({ count: state.count + 1 }));
      return;
    case 'lock':
      // No accessibility access yet (or an older phone): nothing to lock with.
      if (lockScreen()) haptics.tick();
      return;
    case 'settings':
      router.push('/settings');
      return;
    default:
      return;
  }
}
