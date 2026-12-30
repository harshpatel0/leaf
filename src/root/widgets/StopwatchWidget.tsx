import { Flag, Pause, Play, RotateCcw, Timer } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useFrameClock } from '@/hooks/useFrameClock';
import { PinnedLine, PinnedPlayPause } from '@/root/PinnedLine';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { pad } from '@/utils/formatTime';

interface StopwatchData {
  /** Running since (wall clock); null when stopped. */
  startedAt?: number | null;
  /** Time banked before the current run. */
  accumulatedMs?: number;
  /** Lap split times (total elapsed at each lap), oldest first. */
  laps?: number[];
  /** What you called each lap, by position (empty = "Lap N"). */
  lapNames?: string[];
}


function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms));
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor((total % 3_600_000) / 60_000);
  const s = Math.floor((total % 60_000) / 1000);
  const cs = Math.floor((total % 1000) / 10);
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}.${pad(cs)}`;
}

/**
 * Stopwatch with laps. It keeps running while Canopy is closed - only the
 * start time is stored, so the count is always right when you come back.
 */
function StopwatchBody({ card, expanded, fullscreen, narrow, header, update }: WidgetBodyProps) {
  const data = card.data as StopwatchData;
  const colors = useColors();
  const fonts = useFontFamily();
  const running = typeof data.startedAt === 'number';
  // Ticks many times a second - only while you can see it (Root in front, or full screen).
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const appActive = useAppActive();
  const frame = useFrameClock(running && appActive && (onRoot || fullscreen));
  const banked = data.accumulatedMs ?? 0;
  // (Just resumed, the last tick is from before the start.)
  const elapsed = banked + (running && frame > 0 ? Math.max(0, frame - (data.startedAt as number)) : 0);
  const laps = data.laps ?? [];

  const toggle = () => {
    haptics.step();
    if (running) update({ startedAt: null, accumulatedMs: banked + (Date.now() - (data.startedAt as number)) });
    else update({ startedAt: Date.now() });
  };

  const lapOrReset = () => {
    haptics.step();
    if (running) update({ laps: [...laps, banked + (Date.now() - (data.startedAt as number))] });
    else update({ startedAt: null, accumulatedMs: 0, laps: [], lapNames: [] });
  };

  const showControls = expanded || fullscreen;
  const visibleLaps = fullscreen ? laps : laps.slice(narrow ? -2 : -4);
  const buttonSize = narrow ? styles.roundSmall : styles.round;
  const lapNames = data.lapNames ?? [];
  const renameLap = (index: number, name: string) => {
    const next = [...lapNames];
    while (next.length < laps.length) next.push('');
    next[index - 1] = name.trim();
    update({ lapNames: next });
  };

  return (
    <View style={styles.gap}>
      <View style={narrow ? styles.topNarrow : styles.top}>
        <View style={narrow ? undefined : styles.headerCol}>{header}</View>
        <Text adjustsFontSizeToFit numberOfLines={1} style={[styles.clock, narrow && styles.clockNarrow, fullscreen && styles.clockFull, { color: running ? colors.accentText : colors.text, fontFamily: fonts.bold }]}>
          {formatElapsed(elapsed)}
        </Text>
      </View>

      {showControls ? (
        <View style={styles.row}>
          <PressableSurface
            material="inset"
            radius={24}
            style={[buttonSize, !running && elapsed === 0 && styles.disabled]}
            disabled={!running && elapsed === 0}
            onPress={lapOrReset}
          >
            {running ? <Flag size={20} color={colors.text} /> : <RotateCcw size={20} color={colors.text} />}
          </PressableSurface>
          <View style={styles.fill} />
          <PressableSurface material="accent" radius={24} style={buttonSize} onPress={toggle}>
            {running ? (
              <Pause size={22} color={colors.accentInk} fill={colors.accentInk} strokeWidth={0} />
            ) : (
              <Play size={22} color={colors.accentInk} fill={colors.accentInk} strokeWidth={0} />
            )}
          </PressableSurface>
        </View>
      ) : null}

      {showControls && visibleLaps.length > 0 ? (
        <View style={styles.laps}>
          {[...visibleLaps].reverse().map((split, i) => {
            const index = laps.length - i;
            const previous = laps[index - 2] ?? 0;
            return (
              <View key={index} style={[styles.lap, { borderTopColor: colors.border }]}>
                <LapName
                  // Named in the other copy of the card (full screen): start again from the new name.
                  key={lapNames[index - 1] ?? ''}
                  value={lapNames[index - 1] ?? ''}
                  placeholder={`Lap ${index}`}
                  onSave={(name) => renameLap(index, name)}
                />
                {narrow ? null : <Text style={[styles.lapValue, { color: colors.textMuted, fontFamily: fonts.medium }]}>+{formatElapsed(split - previous)}</Text>}
                <Text style={[styles.lapValue, { color: colors.text, fontFamily: fonts.semibold }]}>{formatElapsed(split)}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** A lap's name: tap it to label the lap ("Warm-up", "Hill 2"); left empty it reads "Lap N". */
function LapName({ value, placeholder, onSave }: { value: string; placeholder: string; onSave: (name: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(value);
  const save = () => {
    if (text.trim() !== value) onSave(text);
  };
  return (
    <TextInput
      value={text}
      onChangeText={setText}
      onBlur={save}
      onSubmitEditing={save}
      returnKeyType="done"
      placeholder={placeholder}
      placeholderTextColor={colors.textFaint}
      maxLength={24}
      style={[styles.lapLabel, styles.lapInput, { color: value ? colors.text : colors.textFaint, fontFamily: fonts.medium }]}
    />
  );
}

/** Pinned to Tiles: "Stopwatch: 01:23.45" ticking live, with play / pause. */
function StopwatchPinned({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const data = card.data as StopwatchData;
  const running = typeof data.startedAt === 'number';
  const appActive = useAppActive();
  const frame = useFrameClock(running && appActive);
  const banked = data.accumulatedMs ?? 0;
  // (Just resumed, the last tick is from before the start.)
  const elapsed = banked + (running && frame > 0 ? Math.max(0, frame - (data.startedAt as number)) : 0);
  const toggle = () => {
    if (running) update({ startedAt: null, accumulatedMs: banked + (Date.now() - (data.startedAt as number)) });
    else update({ startedAt: Date.now() });
  };
  return (
    <PinnedLine
      name="Stopwatch"
      info={formatElapsed(elapsed)}
      infoColor={running ? colors.accent : undefined}
      fraction={null}
      onPress={toggle}
      trailing={<PinnedPlayPause playing={running} onPress={toggle} />}
    />
  );
}

export const stopwatchWidget: WidgetDefinition = {
  half: true,
  type: 'stopwatch',
  // Comes back stopped, with what it had counted and its laps.
  archive: (data) => ({ ...data, startedAt: null }),
  name: 'Stopwatch',
  Icon: Timer,
  title: () => 'Stopwatch',
  Body: StopwatchBody,
  Pinned: StopwatchPinned,
  summary: (card: RootCard) => {
    const data = card.data as StopwatchData;
    const banked = data.accumulatedMs ?? 0;
    if (typeof data.startedAt === 'number') return `Running ${formatElapsed(banked + Date.now() - data.startedAt)}`;
    return banked > 0 ? `Stopped at ${formatElapsed(banked)}` : 'Ready';
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 14,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerCol: {
    flex: 1,
  },
  clock: {
    fontSize: 36,
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  clockFull: {
    fontSize: 60,
  },
  clockNarrow: {
    fontSize: 28,
  },
  topNarrow: {
    gap: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  fill: {
    flex: 1,
  },
  round: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundSmall: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.35,
  },
  laps: {
    gap: 0,
  },
  lap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  lapLabel: {
    flex: 1,
    fontSize: 13,
  },
  lapInput: {
    paddingVertical: 0,
  },
  lapValue: {
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
});
