import { BusFront, CalendarClock, Play, RefreshCw, Signal, TrainFront } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { openTransTrack } from '@/native/transtrack';
import { BoxedTime } from '@/ui/BoxedTime';
import { AlertLines, WeatherLine } from '@/root/widgets/transtrack/StopNotes';
import { act } from '@/transtrack/act';
import { distanceText, statusOf, stopLink, stopSettingsLink, upcoming } from '@/transtrack/describe';
import type { Departure, FeedAction, FeedLines, JourneyStop } from '@/transtrack/feed';
import { useCanAct } from '@/transtrack/store';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatAgo, formatClock } from '@/utils/formatTime';
import { SpinWhile } from '@/ui/micro';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

interface StopRowsProps {
  stop: JourneyStop;
  lines: FeedLines;
  limit: number;
  now: number;
  narrow: boolean;
  /** The card is open: everything you can do with the stop shows. */
  open: boolean;
  /** You're on a ride already. */
  riding: boolean;
}

/** A saved stop, what's leaving it next, and "I'm on". Tap for the stop in TransTrack. */
export function StopRows({ stop, lines, limit, now, narrow, open, riding }: StopRowsProps) {
  const colors = useColors();
  const fonts = useFontFamily();
  const Icon = stop.kind === 'train' ? TrainFront : BusFront;
  const rows = upcoming(stop, now).slice(0, limit);
  const lineColor = stop.line ? lines[stop.line]?.color : undefined;
  const sub = [stop.line, stop.metres != null ? distanceText(stop.metres) : null].filter(Boolean).join(GAP);
  return (
    <Pressable
      style={styles.stop}
      onPress={() => {
        haptics.step();
        openTransTrack(stopLink(stop.id));
      }}
    >
      <View style={styles.head}>
        <Icon size={15} color={colors.accent} />
        <Text style={[styles.name, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={narrow ? 1 : 2}>
          {stop.name}
        </Text>
        {lineColor ? <View style={[styles.lineDot, { backgroundColor: lineColor }]} /> : null}
        {sub && !narrow ? (
          <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
        <RefreshStop stop={stop} />
      </View>
      {stop.weather ? <WeatherLine weather={stop.weather} line={stop.line} narrow={narrow} /> : null}
      <AlertLines alerts={stop.alerts} short={!open} />
      {rows.length === 0 ? (
        <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>Nothing leaving soon</Text>
      ) : (
        rows.map((d, i) => <DepartureRow key={`${d.at}:${d.route}:${d.to}:${i}`} departure={d} kind={stop.kind} now={now} narrow={narrow} />)
      )}
      {rows.length > 0 && stop.source === 'live' && stop.liveAt != null && !narrow ? (
        <Text style={[styles.fresh, { color: colors.textFaint, fontFamily: fonts.medium }]}>{`Live${GAP}${formatAgo(stop.liveAt, now)}`}</Text>
      ) : null}
      {narrow ? null : <StopActions stop={stop} open={open} riding={riding} />}
    </Pressable>
  );
}

/** Asks for the stop's live times now, wherever you are; left out when this TransTrack can't. */
function RefreshStop({ stop }: { stop: JourneyStop }) {
  const colors = useColors();
  const [busy, setBusy] = useState(false);
  if (!useCanAct('refresh')) return null;
  return (
    <Pressable
      style={styles.refresh}
      hitSlop={12}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={`Get live times for ${stop.name}`}
      onPress={() => {
        setBusy(true);
        void act('refresh', stop.id).finally(() => setBusy(false));
      }}
    >
      <SpinWhile on={busy}>
        <RefreshCw size={16} color={colors.textMuted} />
      </SpinWhile>
    </Pressable>
  );
}

/** "I'm on" (as in TransTrack: it takes the departure nearest to now, to where you get off), and following the stop. */
function StopActions({ stop, open, riding }: { stop: JourneyStop; open: boolean; riding: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [busy, setBusy] = useState(false);
  const run = (action: FeedAction) => {
    setBusy(true);
    void act(action, stop.id).finally(() => setBusy(false));
  };
  const { getOff, following } = stop;
  const label = [styles.actionText, { color: colors.text, fontFamily: fonts.bold }];
  // Without a place to get off there's nothing to start; it's set in TransTrack.
  const canBoard = useCanAct('board');
  const canFollow = useCanAct('follow') && open;
  const canRide = canBoard && !riding && (getOff !== null || open);
  if (!canRide && !canFollow) return null;
  return (
    <View style={[styles.actions, busy && styles.faded]}>
      {canRide ? (
        <PressableSurface
          material={getOff ? 'accent' : 'inset'}
          radius={12}
          style={styles.action}
          disabled={busy}
          onPress={() => (getOff ? run('board') : openTransTrack(stopSettingsLink(stop.id)))}
        >
          {getOff ? <Play size={14} color={colors.accentInk} /> : null}
          <Text style={[label, getOff && { color: colors.accentInk }]} numberOfLines={1}>
            {getOff ? `I’m on, to ${getOff}` : 'Set where you get off'}
          </Text>
        </PressableSurface>
      ) : null}
      {canFollow ? (
        <PressableSurface material="inset" radius={12} style={styles.action} disabled={busy} onPress={() => run('follow')}>
          <Text style={label}>{following ? 'Stop following' : 'Follow this stop'}</Text>
        </PressableSurface>
      ) : null}
    </View>
  );
}

function DepartureRow({ departure: d, kind, now, narrow }: { departure: Departure; kind: JourneyStop['kind']; now: number; narrow: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const status = statusOf(d);
  const Source = d.live ? Signal : CalendarClock;
  const detail = [`${d.live ? '' : '~'}${formatClock(d.at)}`, d.platform ? `Plat ${d.platform}` : null, d.cars ? `${d.cars} cars` : null].filter(Boolean).join(GAP);
  return (
    <View style={[styles.row, (d.cancelled || d.notListed) && styles.faded]}>
      <View style={narrow ? undefined : styles.time}>
        <BoxedTime at={d.at} now={now} approx={!d.live && !d.cancelled} size={narrow ? 'small' : 'regular'} />
      </View>
      <View style={styles.text}>
        <View style={styles.top}>
          {kind === 'bus' && d.route ? (
            <Surface material="accent" radius={6} style={styles.route}>
              <Text style={[styles.routeText, { color: colors.accentInk, fontFamily: fonts.heavy }]}>{d.route}</Text>
            </Surface>
          ) : null}
          <Text style={[styles.to, { color: colors.text, fontFamily: fonts.semibold }, d.cancelled && styles.struck]} numberOfLines={1}>
            {narrow ? d.to : `to ${d.to}`}
          </Text>
          {narrow ? null : (
            <View style={styles.status}>
              <Source size={14} color={colors.textMuted} />
              {status ? (
                <Text style={[styles.statusText, { color: status.bad ? colors.danger : colors.textMuted, fontFamily: fonts.medium }]}>{status.text}</Text>
              ) : null}
            </View>
          )}
        </View>
        {narrow ? null : (
          <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
            {detail}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stop: { gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 15, flexShrink: 1 },
  lineDot: { width: 8, height: 8, borderRadius: 4 },
  sub: { fontSize: 12, flexShrink: 1 },
  refresh: { marginLeft: 'auto', width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  note: { fontSize: 13 },
  fresh: { fontSize: 10 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 38, paddingHorizontal: 10 },
  actionText: { fontSize: 13, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 36 },
  faded: { opacity: 0.55 },
  // Fixed: "4 min", "22:45" and "~12 min" all line their text up.
  time: { width: 118 },
  text: { flex: 1, gap: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  route: { paddingHorizontal: 6, paddingVertical: 1 },
  routeText: { fontSize: 12 },
  to: { fontSize: 14, flexShrink: 1 },
  struck: { textDecorationLine: 'line-through' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' },
  statusText: { fontSize: 11 },
  detail: { fontSize: 12 },
});
