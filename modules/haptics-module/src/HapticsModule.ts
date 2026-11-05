import { NativeModule, requireNativeModule } from 'expo';

import type { HapticKind, HapticsCapabilities } from './HapticsModule.types';

declare class HapticsModule extends NativeModule {
  getCapabilities(): HapticsCapabilities;
  /** Plays one haptic; `scale` 0–1 is its strength (0 = nothing). */
  play(kind: HapticKind, scale: number): void;
  /** A run of `count` faint pops, `gapMs` apart, the first after `delayMs`. Rich-haptic phones only. */
  expand(count: number, gapMs: number, delayMs: number, scale: number): void;
  /** Cancels any feedback still playing (an interaction ended mid-pulse). */
  stop(): void;
}

export default requireNativeModule<HapticsModule>('HapticsModule');
