import { Pause, Play } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { ProgressFill } from '@/ui/ProgressFill';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/**
 * The slim line everything pinned to Tiles uses: "Name: info", optional
 * controls on the right, and the pin's bottom edge as a progress bar.
 */
export function PinnedLine({
  name,
  info,
  fraction,
  onPress,
  trailing,
  infoColor,
}: {
  name: string;
  info: string;
  /** 0–1, drawn along the bottom edge; null for none. */
  fraction: number | null;
  onPress: () => void;
  trailing?: React.ReactNode;
  /** Override the info text colour (e.g. accent for a running clock). */
  infoColor?: string;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const slim = useUiStore((state) => state.slimPinned);
  return (
    <Surface material="card" radius={slim ? 14 : 18} style={[styles.surface, slim && styles.surfaceSlim]}>
      <Pressable onPress={onPress} style={[styles.row, slim && styles.rowSlim]}>
        <Text style={[styles.line, slim && styles.lineSlim, { color: infoColor ?? colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={1}>
          <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{name}: </Text>
          {info}
        </Text>
        {trailing}
      </Pressable>
      {fraction !== null ? (
        <View style={[styles.edge, { backgroundColor: colors.borderStrong }]}>
          <ProgressFill fraction={fraction} color={colors.accent} style={styles.edgeFill} />
        </View>
      ) : null}
    </Surface>
  );
}

/** Accent play / pause for a pinned line. */
export function PinnedPlayPause({ playing, onPress }: { playing: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      hitSlop={10}
      onPress={() => {
        haptics.select();
        onPress();
      }}
    >
      {playing ? (
        <Pause size={22} color={colors.accent} fill={colors.accent} strokeWidth={0} />
      ) : (
        <Play size={22} color={colors.accent} fill={colors.accent} strokeWidth={0} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  surface: {
    minHeight: 56,
    marginHorizontal: 4,
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 56,
    paddingHorizontal: 18,
  },
  line: {
    flex: 1,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  // Settings → Slim pinned cards.
  surfaceSlim: {
    minHeight: 42,
  },
  rowSlim: {
    height: 42,
    paddingHorizontal: 14,
    gap: 10,
  },
  lineSlim: {
    fontSize: 13,
  },
  edge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
  },
  edgeFill: {
    height: 3,
  },
});
