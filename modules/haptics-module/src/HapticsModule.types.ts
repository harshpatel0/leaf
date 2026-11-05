/**
 * Microsoft's haptic vocabulary (https://microsoft.design/articles/haptics-design-and-implementation/):
 * hover (light pulse, an action is coming), collide (soft pulse at a limit), align (sharp pulse on a snap),
 * step (firm pulse for a discrete change), grow (rising pulse for motion or a transition), success (ascending),
 * error (descending).
 */
export type HapticKind = 'hover' | 'collide' | 'align' | 'step' | 'grow' | 'success' | 'error';

export interface HapticsCapabilities {
  hasVibrator: boolean;
  /** Can vary strength (needed for the strength slider to do anything on the fallback path). */
  hasAmplitudeControl: boolean;
  /** Supports Android's rich haptic primitives (crisp ticks/clicks with real intensity scaling). */
  hasRichHaptics: boolean;
}
