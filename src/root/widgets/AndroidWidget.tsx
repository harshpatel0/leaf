import { LayoutGrid, Minus, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors, useIsLightTheme, useYouSeed } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { AppWidgetView, deleteAndroidWidget, reconfigureAndroidWidget } from '@/native/widgets';
import { useCardGesture } from '@/root/CardGestureContext';
import { usePairStore } from '@/root/halfPairs';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { haptics } from '@/utils/haptics';

export type WidgetFrame = 'card' | 'inset' | 'none';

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
  /** Half a Root row wide; two in a row share it. */
  half?: boolean;
  /** What it sits in: a card, an inset, or nothing (floats on the background). Default card. */
  frame?: WidgetFrame;
  /** Padding taken off, so the widget reaches the card's edge. */
  flushLeft?: boolean;
  flushRight?: boolean;
  flushBottom?: boolean;
}

const HANDLE_HEIGHT = 22;
const STEP_DP = 8;
const DEFAULT_MAX_DP = 640;
/** The card's side padding (Compact Root cards uses the smaller one) and how far a widget normally overhangs it. */
const CARD_PAD_X = { normal: 20, compact: 16 };
const SIDE_OVERHANG = 8;

/**
 * An Android widget's height - and, when another Android widget shares its row, the row's: the same for both,
 * as tall as the taller of their minimums needs and no taller than the lower of their maximums allows (if those
 * clash the minimum wins - nothing is cut off). Resizing either sets both.
 */
function useSharedHeight(card: RootCard) {
  const own = card.data as unknown as AndroidWidgetData;
  const partnerId = usePairStore((state) => state.partner[card.id]);
  const partnerCard = useRootStore((state) => (partnerId ? state.cards.find((c) => c.id === partnerId) : undefined));
  const other = partnerCard?.type === 'android' ? (partnerCard.data as unknown as AndroidWidgetData) : null;
  const lo = Math.max(own.minHeightDp, other?.minHeightDp ?? 0);
  const hi = Math.max(lo, Math.min(own.maxHeightDp ?? DEFAULT_MAX_DP, other ? (other.maxHeightDp ?? DEFAULT_MAX_DP) : DEFAULT_MAX_DP));
  // Limits last: rounding to a step must not land outside them.
  const snap = (h: number) => Math.min(hi, Math.max(lo, Math.round(h / STEP_DP) * STEP_DP));
  return {
    height: snap(Math.max(own.heightDp, other?.heightDp ?? 0)),
    snap,
    /** Writes the height to this widget and the one beside it. */
    apply: (h: number) => {
      const next = snap(h);
      const store = useRootStore.getState();
      store.updateCardData(card.id, { heightDp: next });
      if (partnerCard && other) store.updateCardData(partnerCard.id, { heightDp: next });
    },
  };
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
 * re-lays itself out for the new size. In the widget's settings: half width,
 * what frames it (or nothing), and padding taken off its sides and bottom.
 */
function AndroidWidgetBody({ card, expanded, fullscreen, header }: WidgetBodyProps) {
  const data = card.data as unknown as AndroidWidgetData;
  const shared = useSharedHeight(card);
  const colors = useColors();
  const fonts = useFontFamily();
  const cardGesture = useCardGesture();
  const compact = useUiStore((state) => state.compactCards);
  const [liveHeight, setLiveHeight] = useState<number | null>(null);
  const height = liveHeight ?? shared.height;
  // No frame: the widget is the whole card - no title, no padding, never folded away.
  const bare = !fullscreen && data.frame === 'none';
  const padX = compact ? CARD_PAD_X.compact : CARD_PAD_X.normal;
  // Padding taken off (the frame does that - see CardFrame): the widget reaches the edge, the title keeps its own.
  const edge = (flush: boolean | undefined) => (bare ? 0 : fullscreen ? -SIDE_OVERHANG : flush ? 0 : -SIDE_OVERHANG);
  const titleInset = (flush: boolean | undefined) => (!fullscreen && flush ? padX : 0);
  const flushBottom = !fullscreen && !bare && data.flushBottom === true;
  // The handle sits over the widget's bottom edge when there's no room under it.
  const overlayHandle = !fullscreen && (bare || flushBottom);

  let resize = Gesture.Pan()
    .runOnJS(true)
    .minDistance(2)
    .onStart(() => haptics.step())
    // The saved height doesn't change until the drag ends, so it is where the drag started.
    .onUpdate((e) => setLiveHeight(shared.snap(shared.height + e.translationY)))
    .onEnd((e) => {
      shared.apply(shared.height + e.translationY);
      haptics.align();
    })
    .onFinalize(() => setLiveHeight(null));
  // Dragging the handle resizes - it never opens the card's actions.
  if (cardGesture) resize = resize.blocksExternalGesture(cardGesture);

  if (!expanded && !fullscreen && !bare) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.medium }]}>{data.appLabel} widget</Text>
      </View>
    );
  }

  const handle = (
    <GestureDetector gesture={resize}>
      <View style={overlayHandle ? styles.handleOver : styles.handleZone} collapsable={false}>
        <View style={[styles.handle, { backgroundColor: liveHeight !== null ? colors.accent : colors.textFaint }]} />
      </View>
    </GestureDetector>
  );

  return (
    <View style={styles.gap}>
      {bare ? null : <View style={{ paddingLeft: titleInset(data.flushLeft), paddingRight: titleInset(data.flushRight) }}>{header}</View>}
      <View
        style={[
          styles.widget,
          {
            height,
            marginLeft: edge(data.flushLeft),
            marginRight: edge(data.flushRight),
          },
          flushBottom && styles.widgetFlushBottom,
          bare && styles.widgetBare,
        ]}
      >
        <ThemedWidget widgetId={data.widgetId} />
        {overlayHandle ? handle : null}
      </View>
      {fullscreen || overlayHandle ? null : handle}
    </View>
  );
}

function AndroidWidgetSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as unknown as AndroidWidgetData;
  const shared = useSharedHeight(card);
  const colors = useColors();
  const fonts = useFontFamily();
  const frame = data.frame ?? 'card';
  const label = (selected: boolean, text: string) => (
    <Text style={[styles.buttonLabel, { color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{text}</Text>
  );
  const flush = (key: 'flushLeft' | 'flushRight' | 'flushBottom', text: string) => {
    const on = data[key] === true;
    return (
      <SmallButton selected={on} onPress={() => update({ [key]: !on })}>
        {label(on, text)}
      </SmallButton>
    );
  };
  return (
    <>
      <SettingRow label={`Height · ${Math.round(shared.height)} dp`}>
        <SmallButton onPress={() => shared.apply(shared.height - 40)}>
          <Minus size={16} color={colors.text} />
        </SmallButton>
        <SmallButton onPress={() => shared.apply(shared.height + 40)}>
          <Plus size={16} color={colors.text} />
        </SmallButton>
      </SettingRow>
      <SettingRow label="Frame">
        {(['card', 'inset', 'none'] as const).map((option) => (
          <SmallButton key={option} selected={frame === option} onPress={() => update({ frame: option })}>
            {label(frame === option, option === 'card' ? 'Card' : option === 'inset' ? 'Inset' : 'None')}
          </SmallButton>
        ))}
      </SettingRow>
      {frame === 'none' ? null : (
        <SettingRow label="Remove padding">
          {flush('flushLeft', 'Left')}
          {flush('flushRight', 'Right')}
          {flush('flushBottom', 'Bottom')}
        </SettingRow>
      )}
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
  // Android lays the widget out for whatever width it's given.
  half: true,
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  sub: {
    fontSize: 13,
  },
  widget: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  // Reaches the card's bottom edge (no padding under it), which rounds it off itself.
  widgetFlushBottom: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  widgetBare: {
    borderRadius: 0,
  },
  handleZone: {
    height: HANDLE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -6,
    marginBottom: -10,
  },
  handleOver: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: HANDLE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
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
