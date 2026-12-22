import { useUiStore } from '@/data/uiStore';
import { LOOKS } from '@/interface/looks';
import type { InterfaceId, InterfaceLook } from '@/interface/types';

/** Falls back to Ratio for a style this version doesn't have (a backup from a newer one). */
export function lookFor(id: InterfaceId): InterfaceLook {
  return LOOKS[id] ?? LOOKS.ratio;
}

/** The active style's look. */
export function useLook(): InterfaceLook {
  return lookFor(useUiStore((state) => state.interfaceId));
}

/** The active style's look, outside React. Safe while rendering too: changing style remounts the UI (InterfaceBoundary). */
export function currentLook(): InterfaceLook {
  return lookFor(useUiStore.getState().interfaceId);
}

/** A corner radius as the active style draws it. */
export function corner(radius: number): number {
  return currentLook().corner(radius);
}
