import { LayoutGrid, Minus, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { AppWidgetView, deleteAndroidWidget, reconfigureAndroidWidget } from '@/native/widgets';
import { useCardGesture } from '@/root/CardGestureContext';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

export interface AndroidWidgetData {
  widgetId: number;
  provider: string;
  label: string;
  /** What you've called it — shown instead of the widget's own label. Empty: its own label. */
  name?: string;
  appLabel: string;
  /** Current height in dp — resized by dragging the handle. */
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
      haptics.select();
    })
    .onUpdate((e) => setLiveHeight(clampHeight(data, startHeight + e.translationY)))
    .onEnd((e) => {
      update({ heightDp: clampHeight(data, startHeight + e.translationY) });
      haptics.tick();
    })
    .onFinalize(() => setLiveHeight(null));
  // Dragging the handle resizes — it never opens the card's actions.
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
        <AppWidgetView widgetId={data.widgetId} style={StyleSheet.absoluteFill} />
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
      <WidgetName data={data} onSave={(name) => update({ name: name || undefined })} />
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

/** Rename the card; cleared, it goes back to the widget's own name. */
function WidgetName({ data, onSave }: { data: AndroidWidgetData; onSave: (name: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(data.name ?? '');
  const save = () => {
    const next = text.trim();
    if (next !== (data.name ?? '')) onSave(next);
  };
  return (
    <SettingRow label="Name">
      <Surface material="inset" radius={17} style={styles.nameBox}>
        <TextInput
          value={text}
          onChangeText={setText}
          onBlur={save}
          onSubmitEditing={save}
          returnKeyType="done"
          placeholder={data.label}
          placeholderTextColor={colors.textFaint}
          style={[styles.nameInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
    </SettingRow>
  );
}

/**
 * Pinned to Tiles: the widget at the smallest height it allows, full width —
 * as compact as it can go while still being the real thing.
 */
export function PinnedAndroidWidget({ card }: { card: RootCard }) {
  const data = card.data as unknown as AndroidWidgetData;
  return (
    <View style={[styles.pinned, { height: data.minHeightDp }]}>
      <AppWidgetView widgetId={data.widgetId} autoReload style={StyleSheet.absoluteFill} />
    </View>
  );
}

export const androidWidget: WidgetDefinition = {
  type: 'android',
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
  nameBox: {
    width: 180,
    height: 34,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  nameInput: {
    fontSize: 14,
    paddingVertical: 0,
  },
  buttonLabel: {
    fontSize: 13,
  },
});
