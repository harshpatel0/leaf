import { BusFront, CalendarClock, Eye, Radio, Signal, TrainFront, TriangleAlert } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SmallButton } from '@/root/settingsParts';
import { BoxedTime } from '@/root/widgets/commute/BoxedTime';
import { openCommuteAlert } from '@/root/widgets/commute/AlertSheet';
import { splitLandmark, splitStand } from '@/root/widgets/commute/buses';
import { usePollingStore } from '@/root/widgets/commute/pollingStore';
import { distanceToStop, isNearStop } from '@/root/widgets/commute/proximity';
import { lineDisruption, nextScheduledTrain, stopTitle, toggleTracking, trainKey, useCommuteStore, type CommuteStop, type Upcoming } from '@/root/widgets/commute/store';
import { alertDates, type ServiceAlert } from '@/root/widgets/commute/alerts';
import { delayMinutes, isLateNight, stationLabel } from '@/root/widgets/commute/trains';
import { busStatus, busWhereText, whereText } from '@/root/widgets/commute/describe';
import { Surface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';
import { STALE_MS, ago } from '@/root/widgets/commute/ui/shared';
import { styles } from '@/root/widgets/commute/ui/styles';

/** What Transperth says is changing for your stops: tap one to read it on Transperth's site. */
export function AlertList({ alerts, limit, now }: { alerts: ServiceAlert[]; limit: number; now: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (alerts.length === 0) return null;
  const hidden = alerts.length - limit;
  return (
    <View style={styles.alerts}>
      {alerts.slice(0, limit).map((alert) => (
        <Pressable key={alert.url} style={styles.alertRow} onPress={() => openCommuteAlert(alert, now)}>
          <TriangleAlert size={14} color={colors.danger} />
          <View style={styles.alertText}>
            <Text style={[styles.alertTitle, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={2}>
              {alert.title}
            </Text>
            <Text style={[styles.alertSub, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
              {[alertDates(alert, now), alert.services].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </Pressable>
      ))}
      {hidden > 0 ? <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.medium }]}>{`+${hidden} more alert${hidden === 1 ? '' : 's'}`}</Text> : null}
    </View>
  );
}

export function StopBlock({
  stop,
  rows,
  now,
  live,
  realtime = false,
  onRefresh,
  mapped = false,
  onShowMap,
  map,
}: {
  stop: CommuteStop;
  rows: Upcoming[];
  now: number;
  live: { cardId: string; on: boolean } | null;
  /** Realtime buses are on for this card. */
  realtime?: boolean;
  /** Refresh the card's live times (once a minute); returns whether it went ahead. */
  onRefresh: () => boolean;
  /** This is the station the map shows (only marked when there are several to choose from). */
  mapped?: boolean;
  /** Tap the station to bring its map up. */
  onShowMap?: () => void;
  /** This stop's own map, shown under its name (the "under each stop" layout). */
  map?: ReactNode;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const error = useCommuteStore((state) => (stop.kind === 'train' ? state.trains[trainKey(stop)]?.error : state.timetable.error) ?? null);
  const loading = useCommuteStore((state) =>
    stop.kind === 'train' ? !state.trains[trainKey(stop)] && usePollingStore.getState().liveTrains : state.timetable.busy || !state.buses[stop.stopId],
  );
  // Transperth answered but listed no trains at all - a line that's down looks like this.
  const noneListed = useCommuteStore((state) => (stop.kind === 'train' ? state.trains[trainKey(stop)]?.departures.length === 0 : false));
  // With the board empty (only then worked out - these run on every store update): what Transperth says is wrong with the line, and when the timetable says the next train is.
  const disruption = useCommuteStore((state) => (stop.kind === 'train' && state.trains[trainKey(stop)]?.departures.length === 0 ? lineDisruption(stop, state.alerts, now) : null))?.title ?? null;
  const nextTrain = useCommuteStore((state) => (stop.kind === 'train' && state.trains[trainKey(stop)]?.departures.length === 0 ? nextScheduledTrain(stop, state, now) : null));
  // When the live data last arrived: trains' board, or (with realtime on) the bus feed.
  const fetchedAt = useCommuteStore((state) => (stop.kind === 'train' ? state.trains[trainKey(stop)]?.at : realtime ? state.busLive[stop.stopId]?.at : undefined));
  const age = fetchedAt == null ? null : now - fetchedAt;
  // Old data is only worrying when a departure is near: between trains it's rested on purpose.
  const soonDue = rows.length > 0 && rows[0].time - now < 20 * 60_000;
  const stale = stop.kind === 'train' && age != null && age > STALE_MS && (soonDue || rows.length === 0);
  const liveOn = usePollingStore((s) => s.liveTrains);
  // Not within walking distance: nothing is asked of Transperth for it, so it shows the timetable (re-checked as the card re-draws).
  const farM = useCommuteStore((s) => (isNearStop(stop, s.buses) ? null : distanceToStop(stop, s.buses)));
  // ...and a board refreshed by hand shows for a few minutes (see trainBoard).
  const handAge = useCommuteStore((s) => (stop.kind === 'train' && s.trains[trainKey(stop)]?.manual ? now - s.trains[trainKey(stop)].okAt : null));
  const Icon = stop.kind === 'train' ? TrainFront : BusFront;
  const refreshNow = () => {
    if (onRefresh()) haptics.step();
  };
  const title = splitStand(stopTitle(stop));
  const place = splitLandmark(title.main);
  const subtitle =
    stop.kind === 'train'
      ? `${stop.line}${stop.towards ? ` → ${stationLabel(stop.towards)}` : ''}`
      : `Stop ${stop.code}${stop.routes?.length ? ` · ${stop.routes.join(', ')}` : ''}`;

  return (
    <View style={styles.stop}>
      <Pressable style={styles.stopHead} onPress={onShowMap} disabled={!onShowMap}>
        <Icon size={15} color={colors.accent} />
        <View style={styles.stopTitle}>
          <Text style={[styles.stopName, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={2}>
            {place.main}
          </Text>
          {place.landmark ? (
            <Text style={[styles.stopStand, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={2}>
              {place.landmark}
            </Text>
          ) : null}
          {title.stand ? (
            <Text style={[styles.stopStand, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
              {title.stand}
            </Text>
          ) : null}
        </View>
        <Text style={[styles.stopSub, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
          {subtitle}
        </Text>
        {mapped ? <Eye size={13} color={colors.accent} /> : null}
        {live ? (
          <View style={styles.stopLive}>
            <LiveButton cardId={live.cardId} stopId={stop.id} on={live.on} />
          </View>
        ) : null}
      </Pressable>
      {map}
      {stop.kind === 'train' || realtime ? (
        <Pressable onPress={refreshNow}>
          <Text style={[styles.fresh, { color: colors.textFaint, fontFamily: fonts.medium, opacity: stale || error ? 0.9 : 0.55 }]} numberOfLines={2}>
            {stop.kind === 'train'
              ? !liveOn
                ? 'Live trains are off (Transperth settings) - showing the timetable (~)'
                : farM != null
                ? `Not live updating - you’re ${farM < 10_000 ? `${(farM / 1000).toFixed(1)} km` : `${Math.round(farM / 1000)} km`} from here, so Leaf chose not to ask Transperth. ${handAge != null && handAge < 5 * 60_000 ? `Refreshed by hand ${ago(handAge)}` : 'Showing the timetable (~)'} · tap to refresh now`
                : rows.some((r) => r.timetable)
                ? `Live times unavailable${error ? ` (${error})` : ''} - showing the timetable (~)`
                : age == null
                ? 'Getting live times…'
                : stale
                  ? `Last updated ${ago(age)}${error ? ` - ${error}` : ' - tap to refresh'}; times are approximate`
                  : `Live · ${ago(age)}`
              : age == null || age > 60_000
                ? 'Tracking unavailable - showing the timetable (~)'
                : `Tracked · ${ago(age)} · the rest by timetable (~)`}
          </Text>
        </Pressable>
      ) : null}
      {rows.length > 0 ? (
        <Text style={[styles.columnCaption, { color: colors.textFaint, fontFamily: fonts.bold }]}>
          {`LEAVES ${stopTitle(stop).toUpperCase()} IN`}
        </Text>
      ) : null}
      {rows.length === 0 ? (
        loading ? (
          <ActivityIndicator size="small" color={colors.textMuted} style={styles.loading} />
        ) : (
          <Text style={[styles.note, { color: error ? colors.danger : colors.textMuted, fontFamily: fonts.regular }]}>
            {error ?? (noneListed ? noTrainsText(disruption, nextTrain, now) : 'Nothing leaving soon')}
          </Text>
        )
      ) : (
        rows.map((row) => <DepartureRow key={row.key} row={row} stop={stop} now={now} stale={stale} />)
      )}
    </View>
  );
}

/** What to say when a station's board is empty: Transperth's own words for the disruption, done for the night, or just nothing listed. */
function noTrainsText(disruption: string | null, nextTrain: number | null, now: number): string {
  const perthDay = (t: number) => Math.floor((t + 8 * 3600_000) / 86_400_000);
  const when = nextTrain == null ? '' : `${perthDay(nextTrain) === perthDay(now) ? '' : 'tomorrow '}${formatClock(nextTrain)}`;
  if (disruption) return `${disruption}${when ? ` - next train ${when}` : ''}`;
  if (isLateNight(now)) return `That’s the last train for tonight${when ? ` - the next is ${when}` : ' - trains start again tomorrow'}`;
  return 'No trains listed right now - the line may be disrupted';
}

function DepartureRow({ row, stop, now, stale = false }: { row: Upcoming; stop: CommuteStop; now: number; stale?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const train = row.train;
  const table = useCommuteStore((state) => (stop.kind === 'bus' ? state.buses[stop.stopId] : null));
  // Where the train or bus is now: only shown once the row is tapped.
  const [showWhere, setShowWhere] = useState(false);
  const where =
    train && !train.cancelled && !train.notListed && stop.kind === 'train' ? whereText(stop, row, now) : !train && table ? busWhereText(table, row, now) : null;
  const delay = train ? delayMinutes(train) : null;
  const bus = train ? null : busStatus(row);
  // The status sits on the destination line, right-aligned, so the line below stays short.
  const status = train?.status ? { text: train.status, bad: train.cancelled || (delay !== null && delay !== 0) } : bus;
  // A train that isn't being tracked yet (timetable only), or a board that's gone stale, can be off: marked ~ like buses.
  const approx = row.kind === 'bus' ? !row.live : !!train && (stale || !train.live) && !train.cancelled;
  // Where the time comes from: tracked (live icon) or the timetable (calendar icon).
  const tracked = row.kind === 'bus' ? !!row.live : !!train && train.live && !stale;
  // The time was nudged by how late this usually runs (learned on this phone), not by a delay seen just now.
  const scheduledAt = train?.scheduled ?? row.scheduled;
  const usualBy = (train?.learned || row.learned) && scheduledAt ? Math.round((row.time - scheduledAt) / 60_000) : 0;
  const usual = usualBy > 0 ? `Typically delayed by ~${usualBy} min` : null;
  const details = train
    ? [
        `${approx ? '~' : ''}${formatClock(row.time)}`,
        train.platform ? `Plat ${train.platform}` : null,
        train.cars ? `${train.cars} cars` : null,
        train.notListed ? 'Not on Transperth’s board - may be cancelled' : null,
        train.unscheduled ? 'Not in the timetable' : null,
        usual,
      ]
        .filter(Boolean)
        .join(' · ')
    : [`${approx ? '~' : ''}${formatClock(row.time)}`, usual].filter(Boolean).join(' · ');

  return (
    <View style={[styles.row, (train?.cancelled || train?.notListed) && styles.cancelled]}>
      <View style={styles.rowTime}>
        <BoxedTime at={row.time} now={now} approx={approx} />
      </View>
      <Pressable
        style={styles.rowText}
        disabled={!where}
        onPress={() => {
          haptics.step();
          setShowWhere((v) => !v);
        }}
      >
        <View style={styles.rowTop}>
          {row.route ? (
            <Surface material="accent" radius={6} style={styles.routePill}>
              <Text style={[styles.routeText, { color: colors.accentInk, fontFamily: fonts.heavy }]}>{row.route}</Text>
            </Surface>
          ) : null}
          <Text style={[styles.destination, { color: colors.text, fontFamily: fonts.semibold }, train?.cancelled && styles.struck]} numberOfLines={1}>
            {`to ${row.destination}`}
          </Text>
          <View style={styles.statusBox}>
            {train?.cancelled ? null : tracked ? <Signal size={14} color={colors.textMuted} style={styles.source} /> : <CalendarClock size={14} color={colors.textMuted} style={styles.source} />}
            {status ? (
              <Text style={[styles.status, { color: status.bad ? colors.danger : colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
                {status.text}
              </Text>
            ) : null}
          </View>
        </View>
        <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {details}
        </Text>
        {where && showWhere ? (
          <Text style={[styles.detail, { color: colors.accentText, fontFamily: fonts.medium }]} numberOfLines={2}>
            {where}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
}

// ------------------------------------------------------------------ settings

/** What the realtime feed last did: connecting, connected, or why it fell back to the timetable. */
export function BusLiveStatus() {
  const colors = useColors();
  const fonts = useFontFamily();
  const status = useCommuteStore((s) => s.busLiveStatus);
  return (
    <Text style={[styles.hint, { color: status && !status.ok ? colors.danger : colors.textMuted, fontFamily: fonts.regular }]}>
      {status ? status.message : 'Connecting… (it’s tried when a bus stop of this card is on screen)'}
    </Text>
  );
}

/**
 * Follow this stop's trains as a live notification - the next train your
 * way, where it is and when it reaches you - from any app. Tap again to stop.
 */
export function LiveButton({ cardId, stopId, on }: { cardId: string; stopId: string; on: boolean }) {
  const colors = useColors();
  return (
    <SmallButton
      selected={on}
      onPress={() => {
        const started = toggleTracking(cardId, stopId);
        if (started) haptics.success();
        else haptics.step();
      }}
    >
      <Radio size={16} color={on ? colors.accentInk : colors.text} />
    </SmallButton>
  );
}
