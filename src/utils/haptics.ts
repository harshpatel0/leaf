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

/** The pending soft grow that stands in for expand() on phones without rich haptics. */
let expandTimer: ReturnType<typeof setTimeout> | null = null;

function play(kind: HapticKind, intensity = 1): void {
  const strength = useUiStore.getState().hapticStrength * Math.min(1, Math.max(0, intensity));
  if (strength <= 0) return;
  try {
    HapticsModule.play(kind, strength);
  } catch {
    // No vibrator / module unavailable - haptics are never essential.
  }
}

/**
 * Leaf's haptics, in Microsoft's vocabulary (https://microsoft.design/articles/haptics-design-and-implementation/).
 * Small bumps, never buzzes. Every call is scaled by the global strength in Settings (0 turns them off), and takes an
 * optional intensity (0-1) to go lighter still. Rules, from the same guidelines:
 * - Only for something the person did (or a result they're waiting on); not noise.
 * - One waveform per kind of moment, the same everywhere; never mix two for one interaction.
 * - Fire with the visual change, not after it (under 50 ms).
 * - Nothing here is essential: the screen has to read fine with haptics off.
 */
export const haptics = {
  /** A light pulse: over something that an action is coming from (a drop target, passing over a menu item). */
  hover: (intensity?: number) => play('hover', intensity),
  /** A soft pulse at a limit (the first or last page, the end of a list). */
  collide: (intensity?: number) => play('collide', intensity),
  /** A sharp pulse when something snaps into place (a resize, an icon landing, a pull reaching its threshold). */
  align: (intensity?: number) => play('align', intensity),
  /** A firm pulse for a discrete change: a choice, a toggle, a step along a slider. */
  step: (intensity?: number) => play('step', intensity),
  /** A rising pulse for motion or a transition: a menu coming out, a card expanding, a drag lifting. */
  grow: (intensity?: number) => play('grow', intensity),
  /** Ascending: what was asked for is done. */
  success: (intensity?: number) => play('success', intensity),
  /** Descending: it didn't work. */
  error: (intensity?: number) => play('error', intensity),
  /** A step at an explicit strength, not scaled by Settings - previews the strength slider before it's saved. */
  preview: (strength: number) => {
    if (strength <= 0) return;
    try {
      HapticsModule.play('step', strength);
    } catch {
      // Haptics are never essential.
    }
  },
  /**
   * A run of faint pops as elements come into view (a menu's cards, a drawer's rows, a folder's tiles): `count` of them,
   * `gapMs` apart, the first after `delayMs`. Phones without rich haptics get one soft grow instead.
   */
  expand: (count: number, gapMs = 60, delayMs = 0) => {
    const strength = useUiStore.getState().hapticStrength;
    if (strength <= 0 || count <= 0) return;
    if (expandTimer) clearTimeout(expandTimer);
    if (!getHapticsCapabilities().hasRichHaptics) {
      expandTimer = setTimeout(() => play('grow'), delayMs);
      return;
    }
    try {
      HapticsModule.expand(count, gapMs, delayMs, strength);
    } catch {
      // Haptics are never essential.
    }
  },
  /** Cancels feedback still playing, for when an interaction ends. */
  stop: () => {
    if (expandTimer) clearTimeout(expandTimer);
    expandTimer = null;
    try {
      HapticsModule.stop();
    } catch {
      // Haptics are never essential.
    }
  },
};

/**
 * Fires `fire` only if the finger is still on the target `ms` later: a deliberate arrival, not a pass-through
 * (Microsoft's timer debounce; 50 ms is below what feels like lag). `enter` starts the wait, `leave` cancels it.
 */
export function intentHaptic(fire: () => void, ms = 50) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const leave = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return {
    enter: () => {
      leave();
      timer = setTimeout(fire, ms);
    },
    leave,
  };
}

/** Warms the capability check off the first interaction. */
export function startHapticsSync(): void {
  getHapticsCapabilities();
}
