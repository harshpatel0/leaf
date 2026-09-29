/** Feedback kinds, from subtlest to firmest. */
export type HapticKind = 'tick' | 'select' | 'confirm';

export interface HapticsCapabilities {
  hasVibrator: boolean;
  /** Can vary strength (needed for the strength slider to do anything on the fallback path). */
  hasAmplitudeControl: boolean;
  /** Supports Android's rich haptic primitives (crisp ticks/clicks with real intensity scaling). */
  hasRichHaptics: boolean;
}
