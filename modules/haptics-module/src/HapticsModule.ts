import { NativeModule, requireNativeModule } from 'expo';

import type { HapticKind, HapticsCapabilities } from './HapticsModule.types';

declare class HapticsModule extends NativeModule {
  getCapabilities(): HapticsCapabilities;
  /** Plays one haptic; `scale` 0–1 is its strength (0 = nothing). */
  play(kind: HapticKind, scale: number): void;
  /** Cancels any feedback still playing (an interaction ended mid-pulse). */
  stop(): void;
}

export default requireNativeModule<HapticsModule>('HapticsModule');
