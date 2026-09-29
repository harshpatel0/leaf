export interface IconPackSummary {
  packageName: string;
  name: string;
  /** `file://` URI of the icon pack app's own launcher icon, or null if unavailable. */
  previewIconUri: string | null;
  /** Number of apps the pack's appfilter covers (0 = unreadable pack). */
  iconCount: number;
}

export interface IconTarget {
  packageName: string;
  activityName: string | null;
}
