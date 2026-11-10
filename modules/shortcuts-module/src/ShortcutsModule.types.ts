export interface NativeShortcut {
  id: string;
  packageName: string;
  shortLabel: string;
  longLabel: string;
  disabledMessage: string | null;
  isEnabled: boolean;
  /** `file://` PNG of the shortcut's icon, or null if the app gives none. */
  icon: string | null;
  /** Last good render, kept after the app drops or changes the shortcut. Absent on older builds. */
  cachedIcon?: string | null;
}
