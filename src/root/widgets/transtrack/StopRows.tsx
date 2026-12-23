import { BusFront, CalendarClock, Signal, TrainFront } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { openTransTrack } from '@/native/transtrack';
import { BoxedTime } from '@/root/widgets/commute/BoxedTime';
import { distanceText, statusOf, stopLink, upcoming } from '@/transtrack/describe';
import type { Departure, FeedLines, JourneyStop } from '@/transtrack/feed';
import { Surface } from '@/ui/Surface';
import { formatAgo, formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

/** A saved stop and what's leaving it next. Tap for the stop in TransTrack. */
export function StopRows({ stop, lines, limit, now, narrow }: { stop: JourneyStop; lines: FeedLines; limit: number; now: number; narrow: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const Icon = stop.kind === 'train' ? TrainFront : BusFront;
  const rows = upcoming(stop, now).slice(0, limit);
  const lineColor = stop.line ? lines[stop.line]?.color : undefined;
  const sub = [stop.line, stop.metres != null ? distanceText(stop.metres) : null].filter(Boolean).join(' · ');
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
      </View>
      {rows.length === 0 ? (
        <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>Nothing leaving soon</Text>
      ) : (
        rows.map((d, i) => <DepartureRow key={`${d.at}:${d.route}:${d.to}:${i}`} departure={d} kind={stop.kind} now={now} narrow={narrow} />)
      )}
      {rows.length > 0 && stop.source === 'live' && stop.liveAt != null && !narrow ? (
        <Text style={[styles.fresh, { color: colors.textFaint, fontFamily: fonts.medium }]}>{`Live · ${formatAgo(stop.liveAt, now)}`}</Text>
      ) : null}
    </Pressable>
  );
}

function DepartureRow({ departure: d, kind, now, narrow }: { departure: Departure; kind: JourneyStop['kind']; now: number; narrow: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const status = statusOf(d);
  const Source = d.live ? Signal : CalendarClock;
  const detail = [`${d.live ? '' : '~'}${formatClock(d.at)}`, d.platform ? `Plat ${d.platform}` : null, d.cars ? `${d.cars} cars` : null].filter(Boolean).join(' · ');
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
  note: { fontSize: 13 },
  fresh: { fontSize: 10 },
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
