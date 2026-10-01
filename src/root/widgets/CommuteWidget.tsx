import { BusFront, Eye, Minus, Plus, Radio, Search, TrainFront, TriangleAlert, X } from 'lucide-react-native';
import * as Linking from 'expo-linking';
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { PageId } from '@/consts/pages';
import { useServiceKey } from '@/data/connectionsStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { SETTLE_DELAY } from '@/root/settleDelay';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow, useNowSeconds } from '@/hooks/useNow';
import { searchStops, type StopTimetable, type TransitStop } from '@/native/transit';
import { Chip, ChipRow, ConnectionsRow, SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { BoxedTime } from '@/root/widgets/commute/BoxedTime';
import { breakAtLandmark } from '@/root/widgets/commute/buses';
import { BusMap } from '@/root/widgets/commute/BusMap';
import { BUS_LIVE_POLL_MS, BUS_LIVE_SOURCE_ENABLED } from '@/root/widgets/commute/busLive';
import { RailMap } from '@/root/widgets/commute/RailMap';
import {
  DEFAULT_LEAVE,
  ensureTimetable,
  alertsForStops,
  isTracking,
  lineDisruption,
  MAP_ZOOMS,
  nextScheduledTrain,
  journeyTitle,
  loadBusStops,
  busRealtimeOn,
  refreshAlerts,
  refreshBusLive,
  refreshTrains,
  setBusRealtime,
  stopTitle,
  toggleTracking,
  TRAIN_POLL_MS,
  trainKey,
  upcomingFor,
  useCommuteStore,
  type BusStop,
  type CommuteData,
  type CommuteState,
  type CommuteStop,
  type LeaveAlert,
  type TrainStop,
  type Upcoming,
} from '@/root/widgets/commute/store';
import { alertDates, type ServiceAlert } from '@/root/widgets/commute/alerts';
import { delayMinutes, isLateNight, lineEnds, lineStations, stationLabel, TRAIN_LINES } from '@/root/widgets/commute/trains';
import { whereText } from '@/root/widgets/commute/describe';
import { TRAVEL_MODES } from '@/root/widgets/commute/travel';
import { Surface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

const COLLAPSED_STOPS = 2;
const COLLAPSED_ROWS = 2;
const EXPANDED_ROWS = 4;
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
/** Transperth's terms for its data: say where it's available from. Shown in the card's settings. */
const SPATIAL_DATA_CREDIT = 'Transperth Spatial Data is available free of charge from www.transperth.wa.gov.au';

const newId = () => Math.random().toString(36).slice(2, 10);

/** The stop the map watches: the chosen one, else the first that has a map. */
function watchedStop(data: CommuteData, pool: CommuteStop[] = data.stops ?? []): CommuteStop | null {
  return pool.find((s) => s.id === data.watch) ?? pool[0] ?? null;
}

/** The stops that have a map: every train stop, and each bus stop once its timetable has the paths buses come in by. */
const mapStopsOf = (data: CommuteData, buses: Record<string, StopTimetable | null>) =>
  (data.stops ?? []).filter((s) => s.kind === 'train' || !!buses[s.stopId]?.approach?.length);

/** Keeps a set of stops fresh while `active`: live trains every 30s, bus timetable extracts in place. */
function useCommuteRefresh(stops: CommuteStop[], active: boolean, realtime = false) {
  const trainStops = stops.filter((s): s is TrainStop => s.kind === 'train');
  const busIds = stops.filter((s): s is BusStop => s.kind === 'bus').map((s) => s.stopId);
  const trainsKey = trainStops.map(trainKey).join(',');
  const busKey = busIds.join(',');
  const busStops = stops.filter((s): s is BusStop => s.kind === 'bus');
  const busRef = useRef(busStops);
  useEffect(() => {
    busRef.current = busStops;
  });
  const trainsRef = useRef(trainStops);
  useEffect(() => {
    trainsRef.current = trainStops;
  });

  useEffect(() => {
    if (!active || !trainsKey) return;
    const tick = () => trainsRef.current.forEach((stop) => void refreshTrains(stop));
    // A beat after landing, so the cards' first fetches don't all fire in the settle frame.
    const first = setTimeout(tick, SETTLE_DELAY.commute);
    const id = setInterval(tick, TRAIN_POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [active, trainsKey]);

  useEffect(() => {
    if (!active) return;
    if (busKey) void ensureTimetable();
  }, [active, busKey]);

  // Realtime buses (opt-in, experimental): the stops on screen, every ~20 s, backing off by itself on errors.
  useEffect(() => {
    if (!active || !realtime || !busKey) return;
    const tick = () => busRef.current.forEach((stop) => void refreshBusLive(stop));
    const first = setTimeout(tick, SETTLE_DELAY.commute);
    const id = setInterval(tick, BUS_LIVE_POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [active, realtime, busKey]);

  // Service alerts: checked when the card is on screen, and every few minutes after (it only asks Transperth every 15).
  const anyStops = stops.length > 0;
  useEffect(() => {
    if (!active || !anyStops) return;
    const first = setTimeout(() => void refreshAlerts(), SETTLE_DELAY.commute);
    const id = setInterval(() => void refreshAlerts(), 5 * 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [active, anyStops]);

}

/**
 * Commute: your train stations and bus stops, with what's leaving next as
 * boxed figures. Trains are live from Transperth (delays, platform, cars);
 * buses come from the official timetable, marked ~. Expanded, a wireframe
 * map shows the trains coming in to the station you watch.
 */
function CommuteBody({ card, expanded, fullscreen, header }: WidgetBodyProps) {
  const data = card.data as CommuteData;
  const stops = data.stops ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const appActive = useAppActive();
  const active = appActive && (onRoot || fullscreen);
  const open = expanded || fullscreen;
  // Ticking each second only while it's open (the train map crawls along); collapsed, the
  // minute clock is all its times need, so it isn't re-rendered every second.
  const minute = useNow();
  const now = useNowSeconds(active && open) || minute;
  // Just the live departures: the timetable's busy flag and travel times don't concern this body.
  const trains = useCommuteStore((s) => s.trains);
  const buses = useCommuteStore((s) => s.buses);
  const alertList = useCommuteStore((s) => s.alerts);
  const busLive = useCommuteStore((s) => s.busLive);
  const state = useMemo(() => ({ trains, buses, alerts: alertList, busLive }), [trains, buses, alertList, busLive]);
  const shown = open ? stops : stops.slice(0, COLLAPSED_STOPS);
  const mapStops = open && data.map !== false ? mapStopsOf(data, buses) : [];
  const watch = mapStops.length > 0 ? watchedStop(data, mapStops) : null;
  const eachMap = data.mapLayout === 'each';
  const watchStop = (id: string) => {
    if (id !== data.watch) useRootStore.getState().updateCardData(card.id, { watch: id });
  };
  // Only what's on the card (and the watched station's map): a collapsed card doesn't fetch the stops it hides.
  useCommuteRefresh(watch && !shown.includes(watch) ? [...shown, watch] : shown, active, busRealtimeOn(data));

  if (stops.length === 0) {
    return (
      <View style={styles.gap}>
        {header}
        <Text style={[styles.empty, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Add a train station or bus stop in this card’s settings.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      {header}
      {watch && !eachMap ? (
        <View>
          <MapCarousel
            stops={mapStops}
            current={watch.id}
            onChange={watchStop}
            state={state}
            now={now}
            height={fullscreen ? 300 : 190}
          />
          <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.medium }]}>
            {watch.kind === 'train'
              ? `Trains coming to ${stationLabel(watch.station)} · arrows show which way${watch.towards ? `, faded ones aren't going to ${stationLabel(watch.towards)}` : ''} · minutes until they get there`
              : `Buses due at ${watch.name} · placed from the ${busRealtimeOn(data) ? 'timetable and Transperth’s tracking where available' : 'timetable, so approximate'} · route and minutes until they get there`}
          </Text>
        </View>
      ) : null}
      <AlertList alerts={alertsForStops(stops, state, now)} limit={open ? 3 : 1} now={now} />
      {shown.map((stop) => (
        <StopBlock
          key={stop.id}
          stop={stop}
          rows={upcomingFor(stop, state, now, open ? EXPANDED_ROWS : COLLAPSED_ROWS)}
          now={now}
          live={{ cardId: card.id, on: isTracking(data, stop.id, now) }}
          mapped={!eachMap && watch && mapStops.length > 1 && stop.id === watch.id ? true : false}
          onShowMap={!eachMap && watch && mapStops.length > 1 && mapStops.some((m) => m.id === stop.id) ? () => watchStop(stop.id) : undefined}
          map={eachMap && mapStops.some((m) => m.id === stop.id) ? <StopMap stop={stop} state={state} now={now} height={fullscreen ? 240 : 170} /> : undefined}
        />
      ))}
      {!open && stops.length > COLLAPSED_STOPS ? (
        <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.medium }]}>+{stops.length - COLLAPSED_STOPS} more</Text>
      ) : null}
    </View>
  );
}

/** Maps move slowly (a bus a few pixels a minute), so they redraw every few seconds, not every second. */
const MAP_TICK_MS = 5000;

/** One stop's map: trains on their line, or the buses due on their way in. */
const StopMap = memo(function StopMap({ stop, state, now, height }: { stop: CommuteStop; state: Pick<CommuteState, 'trains' | 'buses' | 'alerts' | 'busLive'>; now: number; height: number }) {
  // Memoised on the 5 s tick, so the per-second clock doesn't rebuild the map.
  const at = Math.floor(now / MAP_TICK_MS) * MAP_TICK_MS;
  return useMemo(() => {
    if (stop.kind === 'train') {
      return <RailMap line={stop.line} station={stop.station} towards={stop.towards} departures={state.trains[trainKey(stop)]?.departures ?? []} now={at} height={height} zoom={stop.zoom} />;
    }
    const table = state.buses[stop.stopId];
    return table ? <BusMap table={table} rows={upcomingFor(stop, state, at, 10)} now={at} height={height} zoom={stop.zoom} /> : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop, state.trains, state.buses, state.alerts, state.busLive, at, height]);
});

/**
 * The maps side by side - trains on their line, buses on their way in: swipe to move between
 * stops, or tap a stop below. With one it's just its map. Only the map in view and its neighbours
 * draw, so the rest cost nothing.
 */
function MapCarousel({
  stops,
  current,
  onChange,
  state,
  now,
  height,
}: {
  stops: CommuteStop[];
  current: string;
  onChange: (id: string) => void;
  state: Pick<CommuteState, 'trains' | 'buses' | 'alerts' | 'busLive'>;
  now: number;
  height: number;
}) {
  const colors = useColors();
  const scroller = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const index = Math.max(0, stops.findIndex((s) => s.id === current));
  // Where the carousel sits, so a swipe that ends on the current map (or a tap that moves it) isn't answered twice.
  const settled = useRef(index);

  useEffect(() => {
    if (width === 0 || settled.current === index) return;
    settled.current = index;
    scroller.current?.scrollTo({ x: index * width, animated: true });
  }, [index, width]);

  const onLayout = (e: LayoutChangeEvent) => {
    const next = e.nativeEvent.layout.width;
    if (next === width) return;
    setWidth(next);
    scroller.current?.scrollTo({ x: index * next, animated: false });
  };

  const onSwiped = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width === 0) return;
    const at = Math.min(stops.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width)));
    if (at === settled.current) return;
    settled.current = at;
    haptics.select();
    onChange(stops[at].id);
  };

  if (stops.length === 1) {
    return <StopMap stop={stops[0]} state={state} now={now} height={height} />;
  }

  return (
    <View onLayout={onLayout}>
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onSwiped}
        scrollEventThrottle={64}
      >
        {stops.map((stop, i) => (
          <View key={stop.id} style={{ width: width || '100%', height }}>
            {Math.abs(i - index) <= 1 ? (
              <StopMap stop={stop} state={state} now={now} height={height} />
            ) : null}
          </View>
        ))}
      </ScrollView>
      <View style={styles.dots}>
        {stops.map((stop, i) => (
          <View key={stop.id} style={[styles.dot, { backgroundColor: i === index ? colors.accent : colors.border }]} />
        ))}
      </View>
    </View>
  );
}

/** What Transperth says is changing for your stops: tap one to read it on Transperth's site. */
function AlertList({ alerts, limit, now }: { alerts: ServiceAlert[]; limit: number; now: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (alerts.length === 0) return null;
  const hidden = alerts.length - limit;
  return (
    <View style={styles.alerts}>
      {alerts.slice(0, limit).map((alert) => (
        <Pressable key={alert.url} style={styles.alertRow} onPress={() => void Linking.openURL(alert.url)}>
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

function StopBlock({
  stop,
  rows,
  now,
  live,
  mapped = false,
  onShowMap,
  map,
}: {
  stop: CommuteStop;
  rows: Upcoming[];
  now: number;
  live: { cardId: string; on: boolean } | null;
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
    stop.kind === 'train' ? !state.trains[trainKey(stop)] : state.timetable.busy || !state.buses[stop.stopId],
  );
  // Transperth answered but listed no trains at all - a line that's down looks like this.
  const noneListed = useCommuteStore((state) => (stop.kind === 'train' ? state.trains[trainKey(stop)]?.departures.length === 0 : false));
  // With the board empty: what Transperth says is wrong with the line, and when the timetable says the next train is.
  const disruption = useCommuteStore((state) => (stop.kind === 'train' ? lineDisruption(stop, state.alerts, now) : null))?.title ?? null;
  const nextTrain = useCommuteStore((state) => (stop.kind === 'train' ? nextScheduledTrain(stop, state, now) : null));
  const Icon = stop.kind === 'train' ? TrainFront : BusFront;
  const subtitle =
    stop.kind === 'train'
      ? `${stop.line}${stop.towards ? ` → ${stationLabel(stop.towards)}` : ''}`
      : `Stop ${stop.code}${stop.routes?.length ? ` · ${stop.routes.join(', ')}` : ''}`;

  return (
    <View style={styles.stop}>
      <Pressable style={styles.stopHead} onPress={onShowMap} disabled={!onShowMap}>
        <Icon size={15} color={colors.accent} />
        <Text style={[styles.stopName, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={2}>
          {breakAtLandmark(stopTitle(stop))}
        </Text>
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
        rows.map((row) => <DepartureRow key={row.key} row={row} stop={stop} now={now} />)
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

function DepartureRow({ row, stop, now }: { row: Upcoming; stop: CommuteStop; now: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const train = row.train;
  const where = train && !train.cancelled && stop.kind === 'train' ? whereText(stop, row, now) : null;
  const delay = train ? delayMinutes(train) : null;
  const statusColor = train?.cancelled || (delay !== null && delay !== 0) ? colors.danger : colors.textMuted;
  const details = train
    ? [`Leaves ${formatClock(row.time)}`, train.platform ? `Plat ${train.platform}` : null, train.cars ? `${train.cars} cars` : null].filter(Boolean).join(' · ')
    : `Leaves ~${formatClock(row.time)}`;

  return (
    <View style={[styles.row, train?.cancelled && styles.cancelled]}>
      <View style={styles.rowTime}>
        <BoxedTime at={row.time} now={now} approx={row.kind === 'bus' && !row.live} />
      </View>
      <View style={styles.rowText}>
        <View style={styles.rowTop}>
          {row.route ? (
            <Surface material="accent" radius={6} style={styles.routePill}>
              <Text style={[styles.routeText, { color: colors.accentInk, fontFamily: fonts.heavy }]}>{row.route}</Text>
            </Surface>
          ) : null}
          <Text style={[styles.destination, { color: colors.text, fontFamily: fonts.semibold }, train?.cancelled && styles.struck]} numberOfLines={1}>
            {`to ${row.destination}`}
          </Text>
        </View>
        <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {details}
          {train?.status ? <Text style={{ color: statusColor }}>{` · ${train.status}`}</Text> : null}
        </Text>
        {where ? (
          <Text style={[styles.detail, { color: colors.accent, fontFamily: fonts.medium }]} numberOfLines={2}>
            {where}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ settings

/** What the realtime feed last did: connecting, connected, or why it fell back to the timetable. */
function BusLiveStatus() {
  const colors = useColors();
  const fonts = useFontFamily();
  const status = useCommuteStore((s) => s.busLiveStatus);
  return (
    <Text style={[styles.hint, { color: status && !status.ok ? colors.danger : colors.textMuted, fontFamily: fonts.regular }]}>
      {status ? status.message : 'Connecting… (it’s tried when a bus stop of this card is on screen)'}
    </Text>
  );
}

function CommuteSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as CommuteData;
  const stops = data.stops ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const [adding, setAdding] = useState<'train' | 'bus' | null>(null);
  const watch = watchedStop(data);

  const setStops = (next: CommuteStop[]) => {
    update({ stops: next });
    // After the store has the new list (it's read from there).
    setTimeout(() => void ensureTimetable(), 0);
  };
  const add = (stop: CommuteStop) => {
    haptics.tick();
    setStops([...stops, stop]);
    setAdding(null);
  };

  return (
    <>
      {stops.map((stop) => (
        <StopSetting
          key={stop.id}
          stop={stop}
          onChange={(next) => setStops(stops.map((s) => (s.id === stop.id ? next : s)))}
          onRemove={() => setStops(stops.filter((s) => s.id !== stop.id))}
        />
      ))}
      <SettingRow label="Add">
        <SmallButton selected={adding === 'train'} onPress={() => setAdding(adding === 'train' ? null : 'train')}>
          <View style={styles.buttonRow}>
            <TrainFront size={15} color={adding === 'train' ? colors.accentInk : colors.text} />
            <Text style={[styles.buttonLabel, { color: adding === 'train' ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>Train</Text>
          </View>
        </SmallButton>
        <SmallButton selected={adding === 'bus'} onPress={() => setAdding(adding === 'bus' ? null : 'bus')}>
          <View style={styles.buttonRow}>
            <BusFront size={15} color={adding === 'bus' ? colors.accentInk : colors.text} />
            <Text style={[styles.buttonLabel, { color: adding === 'bus' ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>Bus</Text>
          </View>
        </SmallButton>
      </SettingRow>
      {adding === 'train' ? <TrainPicker onPick={add} /> : null}
      {adding === 'bus' ? <BusPicker onPick={add} /> : null}

      {stops.length > 0 ? (
        <>
          {BUS_LIVE_SOURCE_ENABLED ? (
            <>
            <SettingRow label={stops.some((s) => s.kind === 'bus') ? 'Realtime buses · experimental' : 'Realtime buses · experimental (no bus stops yet)'}>
              <SmallButton selected={busRealtimeOn(data)} onPress={() => setBusRealtime(card.id, !busRealtimeOn(data))}>
                <Text style={[styles.buttonLabel, { color: busRealtimeOn(data) ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                  {busRealtimeOn(data) ? 'On' : 'Off · timetable'}
                </Text>
              </SmallButton>
            </SettingRow>
            {busRealtimeOn(data) ? <BusLiveStatus /> : null}
            </>
          ) : null}
          <SettingRow label="Map">
            <SmallButton selected={data.map !== false} onPress={() => update({ map: data.map === false })}>
              <Text style={[styles.buttonLabel, { color: data.map !== false ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                {data.map !== false ? 'On' : 'Off'}
              </Text>
            </SmallButton>
          </SettingRow>
          {data.map !== false && stops.length > 1 ? (
            <ChipRow label="Layout">
              <Chip label="Carousel" selected={data.mapLayout !== 'each'} onPress={() => update({ mapLayout: 'carousel' })} />
              <Chip label="Under each stop" selected={data.mapLayout === 'each'} onPress={() => update({ mapLayout: 'each' })} />
            </ChipRow>
          ) : null}
          {data.map !== false && stops.length > 1 && data.mapLayout !== 'each' ? (
            <ChipRow label="Watch">
              {stops.map((s) => (
                <Chip key={s.id} label={stopTitle(s)} selected={watch?.id === s.id} onPress={() => update({ watch: s.id })} icon={Eye} />
              ))}
            </ChipRow>
          ) : null}
        </>
      ) : null}

      {stops.length > 0 ? <LeaveSettings card={card} data={data} update={update} /> : null}

      <Text style={[styles.attribution, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Train times live from Transperth. Bus times come from Transperth’s timetable. {SPATIAL_DATA_CREDIT}.
      </Text>
    </>
  );
}

function StopSetting({ stop, onChange, onRemove }: { stop: CommuteStop; onChange: (next: CommuteStop) => void; onRemove: () => void }) {
  const colors = useColors();
  const table = useCommuteStore((state) => (stop.kind === 'bus' ? state.buses[stop.stopId] : null));
  useEffect(() => {
    if (stop.kind === 'bus') void loadBusStops([stop.stopId]);
  }, [stop]);
  const label = stop.kind === 'train' ? `${stationLabel(stop.station)} · ${stop.line.replace(/ Line$/, '')}` : `${stop.name} (${stop.code})`;
  const zoomIndex = Math.max(0, MAP_ZOOMS.indexOf(stop.zoom ?? 1));

  return (
    <>
      <SettingRow label={label}>
        <SmallButton onPress={onRemove}>
          <X size={16} color={colors.text} />
        </SmallButton>
      </SettingRow>
      {stop.kind === 'train' ? (
        <ChipRow label="Towards">
          <Chip label="Any" selected={!stop.towards} onPress={() => onChange({ ...stop, towards: null })} />
          {(lineEnds(stop.line) ?? [])
            .filter((end) => end !== stop.station)
            .map((end) => (
              <Chip key={end} label={stationLabel(end)} selected={stop.towards === end} onPress={() => onChange({ ...stop, towards: end })} />
            ))}
        </ChipRow>
      ) : table && table.routes.length > 1 ? (
        <ChipRow label="Routes">
          {table.routes.map((route) => {
            const on = stop.routes?.includes(route) ?? false;
            return (
              <Chip
                key={route}
                label={route}
                selected={on}
                onPress={() => {
                  const next = on ? (stop.routes ?? []).filter((r) => r !== route) : [...(stop.routes ?? []), route];
                  onChange({ ...stop, routes: next.length ? next : null });
                }}
              />
            );
          })}
        </ChipRow>
      ) : null}
      <SettingRow label={`Map zoom · ${stop.zoom ?? 1}×`}>
        <SmallButton onPress={() => onChange({ ...stop, zoom: MAP_ZOOMS[Math.max(0, zoomIndex - 1)] })}>
          <Minus size={16} color={colors.text} />
        </SmallButton>
        <SmallButton onPress={() => onChange({ ...stop, zoom: MAP_ZOOMS[Math.min(MAP_ZOOMS.length - 1, zoomIndex + 1)] })}>
          <Plus size={16} color={colors.text} />
        </SmallButton>
      </SettingRow>
    </>
  );
}

function TrainPicker({ onPick }: { onPick: (stop: TrainStop) => void }) {
  const [line, setLine] = useState<string | null>(null);
  const [station, setStation] = useState<string | null>(null);
  const colors = useColors();
  const fonts = useFontFamily();
  const ends = line ? (lineEnds(line) ?? []) : [];

  return (
    <View style={styles.picker}>
      <ChipRow label="Line">
        {TRAIN_LINES.map((l) => (
          <Chip
            key={l}
            label={l.replace(/ Line$/, '')}
            selected={line === l}
            onPress={() => {
              setLine(l);
              setStation(null);
            }}
          />
        ))}
      </ChipRow>
      {line ? (
        <ChipRow label="Station">
          {lineStations(line).map((s) => (
            <Chip key={s} label={stationLabel(s)} selected={station === s} onPress={() => setStation(s)} />
          ))}
        </ChipRow>
      ) : null}
      {line && station ? (
        <ChipRow label="Towards">
          <Chip label="Any" onPress={() => onPick({ kind: 'train', id: newId(), line, station, towards: null })} />
          {ends
            .filter((end) => end !== station)
            .map((end) => (
              <Chip key={end} label={stationLabel(end)} onPress={() => onPick({ kind: 'train', id: newId(), line, station, towards: end })} />
            ))}
        </ChipRow>
      ) : (
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          {line ? 'Pick your station' : 'Pick a line'}
        </Text>
      )}
    </View>
  );
}

function BusPicker({ onPick }: { onPick: (stop: BusStop) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const timetable = useCommuteStore((state) => state.timetable);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TransitStop[]>([]);
  // Knows whether the timetable's there (search needs it).
  useEffect(() => {
    void ensureTimetable();
  }, []);

  useEffect(() => {
    if (!timetable.hasData || query.trim().length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchStops(query, 12).then((found) => {
        if (!cancelled) setResults(found);
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, timetable.hasData]);

  if (!timetable.hasData) {
    return (
      <View style={styles.picker}>
        <Text style={[styles.hint, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Bus stops come from Transperth’s timetable: a one-off download of about 28 MB, then a weekly check for changes.
        </Text>
        <SettingRow label={timetable.busy ? 'Downloading…' : (timetable.error ?? 'Timetable')}>
          {timetable.busy ? (
            <ActivityIndicator size="small" color={colors.textMuted} />
          ) : (
            <SmallButton onPress={() => void ensureTimetable(true)}>
              <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Download</Text>
            </SmallButton>
          )}
        </SettingRow>
      </View>
    );
  }

  return (
    <View style={styles.picker}>
      <Surface material="inset" radius={17} style={styles.search}>
        <Search size={15} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Stop number or street"
          placeholderTextColor={colors.textFaint}
          autoCorrect={false}
          style={[styles.searchInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
      {results.map((stop) => (
        <Pressable
          key={stop.id}
          onPress={() => onPick({ kind: 'bus', id: newId(), stopId: stop.id, code: stop.code, name: stop.name, routes: null })}
          style={({ pressed }) => [styles.result, { borderTopColor: colors.border }, pressed && { backgroundColor: colors.tilePressed }]}
        >
          <Text style={[styles.resultCode, { color: colors.accent, fontFamily: fonts.bold }]}>{stop.code}</Text>
          <Text style={[styles.resultName, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
            {stop.name}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function LeaveSettings({ card, data, update }: { card: RootCard; data: CommuteData; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const stops = data.stops ?? [];
  const alert: LeaveAlert = { ...DEFAULT_LEAVE, stopId: stops[0]?.id ?? '', ...(data.leave ?? {}) };
  const travel = useCommuteStore((state) => state.travel[card.id]);
  const orsKey = useServiceKey('openrouteservice');
  const set = (patch: Partial<LeaveAlert>) => update({ leave: { ...alert, ...patch } });

  return (
    <>
      <SettingRow label="Leave alert">
        <SmallButton selected={alert.enabled} onPress={() => set({ enabled: !alert.enabled })}>
          <Text style={[styles.buttonLabel, { color: alert.enabled ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
            {alert.enabled ? 'On' : 'Off'}
          </Text>
        </SmallButton>
      </SettingRow>
      {alert.enabled ? (
        <>
          <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            A live notification counting down to when to leave, for the next train (or bus) you can make. Travel time is routed with OpenRouteService, or estimated from distance without a key.
          </Text>
          <ChipRow label="For">
            {stops.map((s) => (
              <Chip key={s.id} label={stopTitle(s)} selected={alert.stopId === s.id} onPress={() => set({ stopId: s.id })} />
            ))}
          </ChipRow>
          <Field label="From" value={alert.from} placeholder="Home address" onSave={(from) => set({ from })} />
          <ChipRow label="By">
            {TRAVEL_MODES.map((m) => (
              <Chip key={m.key} label={m.label} selected={alert.mode === m.key} onPress={() => set({ mode: m.key })} />
            ))}
          </ChipRow>
          <SettingRow label={`Spare time · ${alert.bufferMin} min`}>
            <SmallButton onPress={() => set({ bufferMin: Math.max(0, alert.bufferMin - 1) })}>
              <Minus size={16} color={colors.text} />
            </SmallButton>
            <SmallButton onPress={() => set({ bufferMin: Math.min(30, alert.bufferMin + 1) })}>
              <Plus size={16} color={colors.text} />
            </SmallButton>
          </SettingRow>
          <ChipRow label="Days">
            {DAY_LETTERS.map((letter, i) => {
              const on = alert.days[i] === '1';
              return (
                <Chip
                  key={i}
                  label={letter}
                  selected={on}
                  onPress={() => set({ days: alert.days.slice(0, i) + (on ? '0' : '1') + alert.days.slice(i + 1) })}
                />
              );
            })}
          </ChipRow>
          <Field label="From time" value={alert.start} placeholder="07:00" onSave={(start) => set({ start })} small />
          <Field label="Until" value={alert.end} placeholder="09:00" onSave={(end) => set({ end })} small />
          <ConnectionsRow services={['openrouteservice']} />
          <Text style={[styles.hint, { color: travel?.error ? colors.danger : colors.textFaint, fontFamily: fonts.regular }]}>
            {travel?.error
              ? travel.error
              : travel?.seconds != null
                ? `${travel.estimated ? 'About' : 'Route:'} ${Math.round(travel.seconds / 60)} min to get there${travel.estimated ? ' (estimated from distance)' : ''}`
                : orsKey
                  ? 'Travel time is checked when the alert starts.'
                  : 'Estimated from distance. Add a free OpenRouteService key for real routes.'}
          </Text>
        </>
      ) : null}
    </>
  );
}

// ------------------------------------------------------------------ small parts

/** A text setting saved on blur / done. */
function Field({ label, value, placeholder, onSave, secret = false, small = false }: { label: string; value: string; placeholder: string; onSave: (value: string) => void; secret?: boolean; small?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(value);
  const save = () => {
    const next = text.trim();
    if (next !== value) onSave(next);
  };
  return (
    <SettingRow label={label}>
      <Surface material="inset" radius={17} style={[styles.field, small && styles.fieldSmall]}>
        <TextInput
          value={text}
          onChangeText={setText}
          onBlur={save}
          onSubmitEditing={save}
          returnKeyType="done"
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          secureTextEntry={secret}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.fieldInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
    </SettingRow>
  );
}

// ------------------------------------------------------------------ pinned / summary

/**
 * Pinned to Tiles: one stop's next departure, as a slim strip. Tap it to move along to your next stop
 * (a long press opens the card instead; with one stop, a tap opens it).
 */
function CommutePinned({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const data = card.data as CommuteData;
  const colors = useColors();
  const fonts = useFontFamily();
  const appActive = useAppActive();
  const minute = useNow();
  const now = useNowSeconds(appActive) || minute;
  const trains = useCommuteStore((s) => s.trains);
  const buses = useCommuteStore((s) => s.buses);
  const busLive = useCommuteStore((s) => s.busLive);
  const state = useMemo(() => ({ trains, buses, busLive }), [trains, buses, busLive]);
  const slim = useUiStore((s) => s.slimPinned);
  // The stop you moved to, else the one being tracked live, else the first.
  const stops = data.stops ?? [];
  const stop = stops.find((s) => s.id === data.pin) ?? stops.find((s) => isTracking(data, s.id, now)) ?? stops[0] ?? null;
  useCommuteRefresh(stop ? [stop] : [], appActive, busRealtimeOn(data));
  if (!stop) return null;
  const position = stops.indexOf(stop);
  const openCard = () => {
    useRootStore.getState().setFocusCard(card.id);
    useUiStore.getState().setCurrentPage(PageId.Root);
  };
  const next = upcomingFor(stop, state, now, 1)[0];
  const Icon = stop.kind === 'train' ? TrainFront : BusFront;
  const where = next && stop.kind === 'train' && !next.train?.cancelled ? whereText(stop, next, now) : null;
  const named = data.name?.trim();
  const heading = named ? `${named} · ${stopTitle(stop)}` : stopTitle(stop);
  const detail = next
    ? `${next.route ? `${next.route} ` : ''}to ${next.destination}${next.train?.status ? ` · ${next.train.status}` : ''}`
    : 'Nothing leaving soon';

  return (
    <Surface radius={slim ? 14 : 18} style={[styles.pinned, slim && styles.pinnedSlim]}>
      <Pressable
        style={styles.pinnedMain}
        onPress={() => {
          if (stops.length < 2) return openCard();
          haptics.select();
          update({ pin: stops[(position + 1) % stops.length].id });
        }}
        onLongPress={openCard}
      >
        <Icon size={slim ? 14 : 16} color={colors.accent} />
        {slim ? (
          // Slim: one line - the stop, then where the train is (or what's next).
          <Text style={[styles.pinnedText, styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
            <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{`${heading}  `}</Text>
            {stops.length > 1 ? <Text style={{ color: colors.textFaint }}>{`${position + 1}/${stops.length}  `}</Text> : null}
            <Text style={where ? { color: colors.accent } : undefined}>{where ?? detail}</Text>
          </Text>
        ) : (
          <View style={styles.pinnedText}>
            <Text style={[styles.pinnedName, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
              {heading}
              {stops.length > 1 ? <Text style={{ color: colors.textFaint, fontFamily: fonts.medium }}>{`  ${position + 1}/${stops.length}`}</Text> : null}
            </Text>
            <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
              {detail}
            </Text>
            {where ? (
              <Text style={[styles.detail, { color: colors.accent, fontFamily: fonts.medium }]} numberOfLines={2}>
                {where}
              </Text>
            ) : null}
          </View>
        )}
        {next ? <BoxedTime at={next.time} now={now} approx={next.kind === 'bus' && !next.live} size="small" /> : null}
      </Pressable>
      <LiveButton cardId={card.id} stopId={stop.id} on={isTracking(data, stop.id, now)} />
    </Surface>
  );
}

/**
 * Follow this stop's trains as a live notification - the next train your
 * way, where it is and when it reaches you - from any app. Tap again to stop.
 */
function LiveButton({ cardId, stopId, on }: { cardId: string; stopId: string; on: boolean }) {
  const colors = useColors();
  return (
    <SmallButton
      selected={on}
      onPress={() => {
        const started = toggleTracking(cardId, stopId);
        if (started) haptics.confirm();
        else haptics.tick();
      }}
    >
      <Radio size={16} color={on ? colors.accentInk : colors.text} />
    </SmallButton>
  );
}

function summary(card: RootCard): string {
  const data = card.data as CommuteData;
  const stop = data.stops?.[0];
  if (!stop) return 'Add a station or stop';
  const named = data.name?.trim() ? `${data.name.trim()} · ` : '';
  const now = Date.now();
  const next = upcomingFor(stop, useCommuteStore.getState(), now, 1)[0];
  if (!next) return `${named}${stopTitle(stop)}`;
  const minutes = Math.max(0, Math.ceil((next.time - now) / 60_000));
  return `${named}${stopTitle(stop)} → ${next.destination} · ${next.kind === 'bus' ? '~' : ''}${minutes} min`;
}

export const commuteWidget: WidgetDefinition = {
  polls: true,
  type: 'commute',
  name: 'Commute',
  Icon: TrainFront,
  // Each card is a journey, named in its settings.
  title: (card: RootCard) => journeyTitle(card.data as CommuteData),
  Body: CommuteBody,
  Settings: CommuteSettings,
  Pinned: CommutePinned,
  summary,
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  empty: {
    fontSize: 14,
  },
  more: {
    fontSize: 12,
  },
  alerts: {
    gap: 6,
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  alertText: {
    flex: 1,
  },
  alertTitle: {
    fontSize: 13,
  },
  alertSub: {
    fontSize: 11,
  },
  stop: {
    gap: 6,
  },
  stopHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stopName: {
    fontSize: 15,
    flexShrink: 1,
  },
  stopSub: {
    fontSize: 12,
    flexShrink: 1,
  },
  loading: {
    alignSelf: 'flex-start',
    marginVertical: 6,
  },
  note: {
    fontSize: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 36,
  },
  cancelled: {
    opacity: 0.55,
  },
  // Fixed: "4 min", "22:45" and "~12 min" all line their text up.
  rowTime: {
    width: 118,
  },
  columnCaption: {
    fontSize: 10,
    letterSpacing: 0.8,
    marginBottom: -2,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  caption: {
    fontSize: 11,
    marginTop: 4,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  routePill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  routeText: {
    fontSize: 12,
  },
  destination: {
    fontSize: 14,
    flexShrink: 1,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  detail: {
    fontSize: 12,
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  buttonLabel: {
    fontSize: 13,
  },
  picker: {
    gap: 4,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    paddingVertical: 4,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 14,
    marginTop: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  resultCode: {
    fontSize: 13,
    minWidth: 46,
  },
  resultName: {
    flex: 1,
    fontSize: 14,
  },
  field: {
    width: 180,
    height: 34,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  fieldSmall: {
    width: 90,
  },
  fieldInput: {
    fontSize: 14,
    paddingVertical: 0,
  },
  attribution: {
    fontSize: 11,
    lineHeight: 15,
    paddingTop: 10,
  },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 10,
    marginHorizontal: 4,
  },
  // Settings → Slim pinned cards.
  pinnedSlim: {
    paddingVertical: 5,
    paddingLeft: 12,
    paddingRight: 8,
  },
  pinnedMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stopLive: {
    marginLeft: 'auto',
  },
  pinnedText: {
    flex: 1,
  },
  pinnedName: {
    fontSize: 14,
  },
});
