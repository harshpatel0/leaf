import HapticsModule, { type HapticKind, type HapticsCapabilities } from 'haptics-module';

import { useUiStore } from '@/data/uiStore';

export type { HapticsCapabilities };

let capabilities: HapticsCapabilities | null = null;

/** Read once; cheap after that. */
export function getHapticsCapabilities(): HapticsCapabilities {
  if (!capabilities) {
    try {
      capabilities = HapticsModule.getCapabilities();
    } catch {
      capabilities = { hasVibrator: false, hasAmplitudeControl: false, hasRichHaptics: false };
    }
  }
  return capabilities;
}

function play(kind: HapticKind, weight = 1): void {
  const strength = useUiStore.getState().hapticStrength * weight;
  if (strength <= 0) return;
  try {
    HapticsModule.play(kind, strength);
  } catch {
    // No vibrator / module unavailable - haptics are never essential.
  }
}

/**
 * Canopy's haptics - small bumps for micro-interactions, never buzzes. Every
 * call is scaled by the global strength in Settings (0 turns them off).
 */
export const haptics = {
  /** Faintest: scrubbing, passing over items, letters on the rail. */
  tick: () => play('tick'),
  /** Fainter than a tick - for a short run of them (cards flying out), on rich-haptic phones only. */
  faint: () => play('tick', 0.4),
  /** Something became selected / opened: Leaf menu item, card actions revealed. */
  select: () => play('select'),
  /** A committed action: long-press menus, peek-all, confirmations. */
  confirm: () => play('confirm', 0.8),
  /** A tick at an explicit strength - previews the slider before it's saved. */
  preview: (strength: number) => {
    if (strength <= 0) return;
    try {
      HapticsModule.play('tick', strength);
    } catch {
      // Haptics are never essential.
    }
  },
};

/** Warms the capability check off the first interaction. */
export function startHapticsSync(): void {
  getHapticsCapabilities();
}
