import { Hourglass, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNowSeconds } from '@/hooks/useNow';
import { PinnedLine, PinnedPlayPause } from '@/root/PinnedLine';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';
import { ChipScroll } from '@/ui/ChipScroll';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { EdgePulse } from '@/ui/micro';
import { cancelTimerAlarm, scheduleTimerAlarm } from '@/utils/timerAlarm';
import { pad } from '@/utils/formatTime';

export interface TimerData {
  /** The length it starts from. */
  durationMs?: number;
  /** Running: when it hits zero. */
  endsAt?: number | null;
  /** Paused: what was left. */
  remainingMs?: number | null;
  /** Scheduled system alert, so it rings even when Canopy is closed. */
  alarmId?: string | null;
  /** When it last hit 0:00 on screen - the card's edge pulses once. */
  finishedAt?: number | null;
}

const DEFAULT_MS = 5 * 60_000;
const PRESET_MINUTES = [1, 3, 5, 10, 15, 30, 60];

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Longest a timer can be set to. */
const MAX_MS = 24 * 3_600_000;

/** The timer's state and actions - shared by the card and its live pin on Tiles. */
function useTimer(card: RootCard, update: (patch: Record<string, unknown>) => void) {
  const data = card.data as TimerData;
  const duration = data.durationMs ?? DEFAULT_MS;
  const running = typeof data.endsAt === 'number';
  const paused = !running && typeof data.remainingMs === 'number';
  const now = useNowSeconds(running);
  const left = running ? (data.endsAt as number) - now : paused ? (data.remainingMs as number) : duration;
  /** The run (its end time) already finished here: a timer can be started from elsewhere, so there's no start to reset on. */
  const finishedRef = useRef<number | null>(null);

  // Hit zero while on screen: a firm tap and back to the start.
  useEffect(() => {
    if (!running || left > 0 || finishedRef.current === data.endsAt) return;
    finishedRef.current = data.endsAt ?? null;
    haptics.success();
    update({ endsAt: null, remainingMs: null, alarmId: null, finishedAt: Date.now() });
  }, [running, left, data.endsAt, update]);

  const start = async () => {
    haptics.step();
    const endsAt = Date.now() + (paused ? (data.remainingMs as number) : duration);
    update({ endsAt, remainingMs: null });
    const alarmId = await scheduleTimerAlarm(endsAt, 'Timer');
    // Paused, reset or deleted while it was being scheduled (the first time asks for permission): it must not ring.
    const current = useRootStore.getState().cards.find((c) => c.id === card.id)?.data as TimerData | undefined;
    if (current?.endsAt !== endsAt) return void cancelTimerAlarm(alarmId);
    update({ alarmId });
  };

  const pause = () => {
    haptics.step();
    void cancelTimerAlarm(data.alarmId);
    update({ endsAt: null, remainingMs: Math.max(0, (data.endsAt as number) - Date.now()), alarmId: null });
  };

  const reset = () => {
    haptics.step();
    void cancelTimerAlarm(data.alarmId);
    update({ endsAt: null, remainingMs: null, alarmId: null });
  };

  return { data, duration, running, paused, left, start, pause, reset };
}

/**
 * Countdown timer: pick a length (presets or ±1 min), start, pause, reset.
 * The "time's up" alert is scheduled with Android, so it goes off even if
 * Canopy isn't open.
 */
function TimerBody({ card, expanded, fullscreen, narrow, header, update }: WidgetBodyProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { data, duration, running, paused, left, start, pause, reset } = useTimer(card, update);

  const setDuration = (ms: number) => {
    haptics.step();
    update({ durationMs: Math.max(1000, Math.min(MAX_MS, ms)) });
  };
  const idle = !running && !paused;
  const showControls = expanded || fullscreen;
  // Half width: the title over a big clock, then one slim row of buttons. Exact times and presets are full-width jobs.
  const fields = showControls && idle && !narrow;

  return (
    <View style={styles.gap}>
      {/* Time's up: one accent pulse along the card's bottom edge. */}
      {fullscreen ? null : <EdgePulse at={data.finishedAt} inset={{ x: 20, bottom: 18 }} />}
      <View style={narrow ? styles.topNarrow : styles.top}>
        <View style={narrow ? undefined : styles.headerCol}>{header}</View>
        {fields ? (
          // Idle and open: the time is three number fields - hours, minutes, seconds.
          <DurationFields ms={duration} large={fullscreen} onChange={(ms) => update({ durationMs: ms })} />
        ) : (
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[styles.clock, narrow && styles.clockNarrow, fullscreen && styles.clockFull, { color: running ? colors.accentText : colors.text, fontFamily: fonts.bold }]}
          >
            {formatCountdown(left)}
          </Text>
        )}
      </View>

      {showControls && idle ? (
        <>
          {narrow ? null : <ChipScroll contentContainerStyle={styles.presets}>
            {PRESET_MINUTES.map((minutes) => {
              const selected = duration === minutes * 60_000;
              return (
                <PressableSurface
                  key={minutes}
                  material={selected ? 'accent' : 'inset'}
                  radius={16}
                  style={styles.preset}
                  onPress={() => setDuration(minutes * 60_000)}
                >
                  <Text style={[styles.presetLabel, { color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                    {minutes < 60 ? `${minutes} min` : '1 h'}
                  </Text>
                </PressableSurface>
              );
            })}
          </ChipScroll>}
          <View style={styles.row}>
            <RoundButton small={narrow} onPress={() => setDuration(duration - 60_000)}>
              <Minus size={20} color={colors.text} />
            </RoundButton>
            <RoundButton small={narrow} onPress={() => setDuration(duration + 60_000)}>
              <Plus size={20} color={colors.text} />
            </RoundButton>
            <View style={styles.fill} />
            <RoundButton small={narrow} accent onPress={() => void start()}>
              <Play size={22} color={colors.accentInk} fill={colors.accentInk} strokeWidth={0} />
            </RoundButton>
          </View>
        </>
      ) : null}

      {showControls && !idle ? (
        <View style={styles.row}>
          <RoundButton small={narrow} onPress={reset}>
            <RotateCcw size={20} color={colors.text} />
          </RoundButton>
          <View style={styles.fill} />
          <RoundButton small={narrow} accent onPress={running ? pause : () => void start()}>
            {running ? (
              <Pause size={22} color={colors.accentInk} fill={colors.accentInk} strokeWidth={0} />
            ) : (
              <Play size={22} color={colors.accentInk} fill={colors.accentInk} strokeWidth={0} />
            )}
          </RoundButton>
        </View>
      ) : null}
    </View>
  );
}

const FIELDS = [
  { key: 'h', label: 'h', max: 23 },
  { key: 'm', label: 'm', max: 59 },
  { key: 's', label: 's', max: 59 },
] as const;

function splitMs(ms: number): [number, number, number] {
  const total = Math.round(ms / 1000);
  return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
}

/**
 * The timer's length as hours / minutes / seconds, each its own number field
 * (0–23, 0–59, 0–59). Changes apply as you type; an all-zero time is ignored.
 */
function DurationFields({ ms, large, onChange }: { ms: number; large: boolean; onChange: (ms: number) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const parts = splitMs(ms);
  /** What's in each field while it's being edited (it may be empty or one digit). */
  const [editing, setEditing] = useState<{ index: number; text: string } | null>(null);

  const set = (index: number, text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 2);
    setEditing({ index, text: digits });
    const next = [...parts] as [number, number, number];
    next[index] = Math.min(FIELDS[index].max, Number(digits || '0'));
    const total = ((next[0] * 60 + next[1]) * 60 + next[2]) * 1000;
    if (total > 0) onChange(total);
  };

  return (
    <View style={styles.fields}>
      {FIELDS.map((field, index) => (
        <View key={field.key} style={styles.fieldRow}>
          {index > 0 ? <Text style={[styles.colon, large && styles.colonFull, { color: colors.textFaint, fontFamily: fonts.bold }]}>:</Text> : null}
          <View style={styles.field}>
            <TextInput
              value={editing?.index === index ? editing.text : pad(parts[index])}
              onChangeText={(text) => set(index, text)}
              onFocus={() => setEditing({ index, text: pad(parts[index]) })}
              onBlur={() => setEditing(null)}
              keyboardType="number-pad"
              maxLength={2}
              selectTextOnFocus
              selectionColor={colors.accent}
              style={[styles.clock, styles.fieldInput, large && styles.clockFull, { color: colors.text, fontFamily: fonts.bold }]}
            />
            <Text style={[styles.fieldLabel, { color: colors.textFaint, fontFamily: fonts.medium }]}>{field.label}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function RoundButton({ children, onPress, accent, small }: { children: React.ReactNode; onPress: () => void; accent?: boolean; small?: boolean }) {
  return (
    <PressableSurface material={accent ? 'accent' : 'inset'} radius={small ? 20 : 24} style={small ? styles.roundSmall : styles.round} onPress={onPress}>
      {children}
    </PressableSurface>
  );
}

/** Pinned to Tiles: "Timer: 04:32" counting down live, play / pause, and the edge draining as it runs. */
function TimerPinned({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const { duration, running, paused, left, start, pause } = useTimer(card, update);
  const total = paused || running ? Math.max(duration, left) : duration;
  return (
    <PinnedLine
      name="Timer"
      info={`${formatCountdown(left)}${paused ? ' paused' : ''}`}
      infoColor={running ? colors.accent : undefined}
      fraction={running || paused ? Math.max(0, left) / total : null}
      onPress={running ? pause : () => void start()}
      trailing={<PinnedPlayPause playing={running} onPress={running ? pause : () => void start()} />}
    />
  );
}

export const timerWidget: WidgetDefinition = {
  half: true,
  type: 'timer',
  // A deleted (or cleared) timer must not ring: its scheduled alarm goes with it.
  onRemove: (card: RootCard) => void cancelTimerAlarm((card.data as TimerData).alarmId),
  // Deleted mid-run it must not come back ringing: keep the length, not the run.
  archive: (data) => ({ ...data, endsAt: null, remainingMs: null, alarmId: null, finishedAt: null }),
  name: 'Timer',
  Icon: Hourglass,
  title: () => 'Timer',
  Body: TimerBody,
  Pinned: TimerPinned,
  summary: (card: RootCard) => {
    const data = card.data as TimerData;
    if (typeof data.endsAt === 'number') return `${formatCountdown(data.endsAt - Date.now())} left`;
    if (typeof data.remainingMs === 'number') return `Paused with ${formatCountdown(data.remainingMs)}`;
    return formatCountdown(data.durationMs ?? DEFAULT_MS);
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
  topNarrow: {
    gap: 2,
  },
  headerCol: {
    flex: 1,
  },
  clock: {
    fontSize: 40,
    letterSpacing: -1,
    fontVariant: ['tabular-nums'],
  },
  fields: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  field: {
    alignItems: 'center',
  },
  fieldInput: {
    minWidth: 44,
    textAlign: 'center',
    padding: 0,
  },
  fieldLabel: {
    fontSize: 11,
    marginTop: -2,
  },
  colon: {
    fontSize: 30,
    marginHorizontal: 1,
  },
  colonFull: {
    fontSize: 48,
  },
  clockFull: {
    fontSize: 64,
  },
  clockNarrow: {
    fontSize: 34,
  },
  presets: {
    gap: 8,
  },
  preset: {
    height: 32,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  presetLabel: {
    fontSize: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
});
