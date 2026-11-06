import { LayoutGrid, Minus, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors, useIsLightTheme, useYouSeed } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { AppWidgetView, deleteAndroidWidget, reconfigureAndroidWidget } from '@/native/widgets';
import { useCardGesture } from '@/root/CardGestureContext';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { haptics } from '@/utils/haptics';

export interface AndroidWidgetData {
  widgetId: number;
  provider: string;
  label: string;
  /** What you've called it - shown instead of the widget's own label. Empty: its own label. */
  name?: string;
  appLabel: string;
  /** Current height in dp - resized by dragging the handle. */
  heightDp: number;
  /** The smallest the widget allows (its min resize height). */
  minHeightDp: number;
  maxHeightDp: number | null;
  hasConfigure: boolean;
}

const HANDLE_HEIGHT = 22;
const STEP_DP = 8;
const DEFAULT_MAX_DP = 640;

function clampHeight(data: AndroidWidgetData, h: number): number {
  const max = data.maxHeightDp ?? DEFAULT_MAX_DP;
  return Math.round(Math.min(max, Math.max(data.minHeightDp, h)) / STEP_DP) * STEP_DP;
}

/** The hosted widget, recoloured to Leaf's theme where it uses Material You colours. */
function ThemedWidget({ widgetId, autoReload }: { widgetId: number; autoReload?: boolean }) {
  const match = useUiStore((state) => state.widgetsMatchTheme);
  const theme = useUiStore((state) => state.theme);
  const accent = useUiStore((state) => state.accent);
  const youSeed = useYouSeed();
  const isLight = useIsLightTheme();
  return (
    <AppWidgetView
      widgetId={widgetId}
      autoReload={autoReload}
      colorSeed={match ? (theme === 'you' ? youSeed : accent) : null}
      leafDark={!isLight}
      style={StyleSheet.absoluteFill}
    />
  );
}

/**
 * A real Android home-screen widget in a card, drawn by Android at the card's
 * width and the chosen height. Drag the handle under it to resize; the widget
 * re-lays itself out for the new size.
 */
function AndroidWidgetBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as unknown as AndroidWidgetData;
  const colors = useColors();
  const fonts = useFontFamily();
  const cardGesture = useCardGesture();
  const [liveHeight, setLiveHeight] = useState<number | null>(null);
  const [startHeight, setStartHeight] = useState(0);
  const height = liveHeight ?? data.heightDp;

  let resize = Gesture.Pan()
    .runOnJS(true)
    .minDistance(2)
    .onStart(() => {
      setStartHeight(data.heightDp);
      haptics.step();
    })
    .onUpdate((e) => setLiveHeight(clampHeight(data, startHeight + e.translationY)))
    .onEnd((e) => {
      update({ heightDp: clampHeight(data, startHeight + e.translationY) });
      haptics.align();
    })
    .onFinalize(() => setLiveHeight(null));
  // Dragging the handle resizes - it never opens the card's actions.
  if (cardGesture) resize = resize.blocksExternalGesture(cardGesture);

  if (!expanded && !fullscreen) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.medium }]}>{data.appLabel} widget</Text>
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      {header}
      <View style={[styles.widget, { height }]}>
        <ThemedWidget widgetId={data.widgetId} />
      </View>
      {fullscreen ? null : (
        <GestureDetector gesture={resize}>
          <View style={styles.handleZone} collapsable={false}>
            <View style={[styles.handle, { backgroundColor: liveHeight !== null ? colors.accent : colors.textFaint }]} />
          </View>
        </GestureDetector>
      )}
    </View>
  );
}

function AndroidWidgetSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as unknown as AndroidWidgetData;
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <>
      <SettingRow label={`Height · ${Math.round(data.heightDp)} dp`}>
        <SmallButton onPress={() => update({ heightDp: clampHeight(data, data.heightDp - 40) })}>
          <Minus size={16} color={colors.text} />
        </SmallButton>
        <SmallButton onPress={() => update({ heightDp: clampHeight(data, data.heightDp + 40) })}>
          <Plus size={16} color={colors.text} />
        </SmallButton>
      </SettingRow>
      {data.hasConfigure ? (
        <SettingRow label="Widget settings">
          <SmallButton onPress={() => void reconfigureAndroidWidget(data.widgetId)}>
            <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Open</Text>
          </SmallButton>
        </SettingRow>
      ) : null}
    </>
  );
}

/**
 * Pinned to Tiles: the widget at the smallest height it allows, full width - 
 * as compact as it can go while still being the real thing.
 */
export function PinnedAndroidWidget({ card }: { card: RootCard }) {
  const data = card.data as unknown as AndroidWidgetData;
  return (
    <View style={[styles.pinned, { height: data.minHeightDp }]}>
      <ThemedWidget widgetId={data.widgetId} autoReload />
    </View>
  );
}

export const androidWidget: WidgetDefinition = {
  type: 'android',
  // The hosted widget itself is released when the card is deleted; there is nothing to bring back.
  archive: () => null,
  name: 'Android widget',
  Icon: LayoutGrid,
  title: (card: RootCard) => {
    const data = card.data as unknown as AndroidWidgetData;
    return data.name || data.label || 'Widget';
  },
  Body: AndroidWidgetBody,
  Settings: AndroidWidgetSettings,
  Pinned: PinnedAndroidWidget,
  summary: (card: RootCard) => `${(card.data as unknown as AndroidWidgetData).appLabel} widget`,
  onRemove: (card: RootCard) => deleteAndroidWidget((card.data as unknown as AndroidWidgetData).widgetId),
  // Added from its own picker (Add widget → Android widget), not the chip row.
  hiddenFromPicker: true,
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  sub: {
    fontSize: 13,
  },
  widget: {
    marginHorizontal: -8,
    borderRadius: 14,
    overflow: 'hidden',
  },
  handleZone: {
    height: HANDLE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -6,
    marginBottom: -10,
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 3,
  },
  pinned: {
    marginHorizontal: 4,
    borderRadius: 18,
    overflow: 'hidden',
  },
  buttonLabel: {
    fontSize: 13,
  },
});
