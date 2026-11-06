/** An installed Android widget you can add. */
export interface AndroidWidgetProvider {
  /** Flattened ComponentName - pass to addWidget. */
  provider: string;
  packageName: string;
  label: string;
  appLabel: string;
  /** `file://` PNG of the widget's preview image (or its app's icon). */
  previewUri: string | null;
  minWidthDp: number;
  minHeightDp: number;
  minResizeHeightDp: number;
  maxResizeHeightDp: number | null;
  resizesVertically: boolean;
  resizesHorizontally: boolean;
  hasConfigure: boolean;
}

export interface AppWidgetViewProps {
  widgetId: number;
  /** Still loading when Leaf comes back to the front: make it again, and ask the widget to update. */
  autoReload?: boolean;
  /** Hex colour to tint widgets that use Material You colours with (Android 14+); null/absent leaves them alone. */
  colorSeed?: string | null;
  /** Whether Leaf's theme is dark - widgets are flipped to match it. */
  leafDark?: boolean;
  style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
}
