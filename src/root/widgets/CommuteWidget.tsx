import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { BellRing, BusFront, ChevronDown, ChevronUp, CalendarClock, Eye, GripVertical, Minus, Pencil, Plus, Radio, Route, Search, Signal, TrainFront, TriangleAlert, X } from 'lucide-react-native';
import { Fragment, memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { newId } from '@/utils/newId';
import { PageId } from '@/consts/pages';
import { useServiceKey } from '@/data/connectionsStore';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { askForLocation, currentFix, hasLocationPermission, useLocationStore } from '@/location/locationStore';
import { SETTLE_DELAY } from '@/root/settleDelay';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow, useNowEvery, useNowSeconds } from '@/hooks/useNow';
import { getRouteTimetable, searchStops, type RouteTimetable, type StopTimetable, type TransitStop } from '@/native/transit';
import { Chip, ChipRow, ConnectionsRow, SettingRow, SmallButton, TextSetting } from '@/root/settingsParts';
import { clockLabel, DAY_NAMES, DEFAULT_WINDOW, daysOf, emptySchedule, scheduleSummary, type CommuteSchedule, type DayWindow } from '@/root/widgets/commute/schedule';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { BoxedTime } from '@/root/widgets/commute/BoxedTime';
import { openCommuteAlert } from '@/root/widgets/commute/AlertSheet';
import { splitLandmark, splitStand } from '@/root/widgets/commute/buses';
import { BusMap } from '@/root/widgets/commute/BusMap';
import { routeDirections } from '@/root/widgets/commute/routeFinder';
import { BUS_LIVE_SOURCE_ENABLED } from '@/root/widgets/commute/busLive';
import { NEAR_RADII_M, POLL_MODES, usePollingStore, type PollMode } from '@/root/widgets/commute/pollingStore';
import { closestStopId } from '@/root/widgets/commute/nearest';
import { distanceToStop, isNearStop, useKeepFixFresh } from '@/root/widgets/commute/proximity';
import { RailMap } from '@/root/widgets/commute/RailMap';
import { activeRide, alertTargetOf, endRide, journeyLegs, placeOfStop, rideBasis, rideHeadline, startJourney, startRide, targetLabel, type Ride } from '@/root/widgets/commute/ride';
import { MAP_TICK_MS } from '@/root/widgets/commute/useGlide';
import {
  activeGroupOf,
  DEFAULT_LEAVE,
  ensureTimetable,
  alertsForStops,
  groupOf,
  isTracking,
  lineDisruption,
  MAP_ZOOMS,
  nextScheduledTrain,
  pollIntervalMs,
  orderedStops,
  journeyTitle,
  loadBusStops,
  manualRefresh,
  busRealtimeOn,
  refreshAlerts,
  refreshBusLive,
  refreshTrains,
  setBusRealtime,
  stopTitle,
  toggleTracking,
  busesLeft,
  trainBoard,
  trainsLeft,
  trainKey,
  upcomingFor,
  useCommuteStore,
  visibleStops,
  type BusStop,
  type CommuteData,
  type CommuteGroup,
  type CommuteState,
  type CommuteStop,
  type LeaveAlert,
  type AlertTarget,
  type TrainStop,
  type Upcoming,
} from '@/root/widgets/commute/store';
import { Holdable, PageMenu } from '@/root/PageTabs';
import { alertDates, type ServiceAlert } from '@/root/widgets/commute/alerts';
import { delayMinutes, isLateNight, lineEnds, lineStations, stationLabel, TRAIN_LINES } from '@/root/widgets/commute/trains';
import { busStatus, busWhereText, whereText } from '@/root/widgets/commute/describe';
import { TRAVEL_MODES } from '@/root/widgets/commute/travel';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

/** How often the card's text (countdowns, statuses) is worked out again while in view; the maps tick each second on their own. */
const TEXT_TICK_MS = 5_000;
const COLLAPSED_STOPS = 2;
const COLLAPSED_ROWS = 2;
const EXPANDED_ROWS = 4;
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
/** Transperth's terms for its data: say where it's available from. Shown in the card's settings. */
const SPATIAL_DATA_CREDIT = 'Transperth Spatial Data is available free of charge from www.transperth.wa.gov.au';


/** Live data older than this is shown as approximate: the board may have moved on (a failed or rate-limited refresh looks like this). */
const STALE_MS = 90_000;
/** The poll loop's beat; each stop is asked about no more often than `pollIntervalMs` says. */
const BEAT_MS = 10_000;

/**
 * Ticks the stops nearest to being due first (the request budget goes to them), each at its own pace.
 * The faster pace near a departure is only for a card being looked at (`watching`); otherwise - the
 * pinned strip, say - it keeps the slow base rate, since nobody's there to see the extra updates.
 */
function pollStops<T extends CommuteStop>(stops: T[], watching: boolean, refresh: (stop: T, maxAgeMs: number) => void) {
  const state = useCommuteStore.getState();
  const now = Date.now();
  stops
    .map((stop) => ({ stop, next: upcomingFor(stop, state, now, 1)[0]?.time ?? Infinity }))
    .sort((a, b) => a.next - b.next)
    .forEach(({ stop, next }) => refresh(stop, pollIntervalMs(Number.isFinite(next) ? next - now : null, stop.kind, watching) - 1500));
}

/** "5 min ago", "3h ago", "2d ago". */
const agoLong = (ms: number) => (ms < 3600_000 ? ago(ms) : ms < 86_400_000 ? `${Math.round(ms / 3600_000)}h ago` : `${Math.round(ms / 86_400_000)}d ago`);

/** "12s ago", "3 min ago". */
const ago = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))}s ago` : `${Math.round(ms / 60_000)} min ago`);

/** The stop the map watches: the chosen one, else the first that has a map. */
function watchedStop(data: CommuteData, pool: CommuteStop[] = data.stops ?? []): CommuteStop | null {
  return pool.find((s) => s.id === data.watch) ?? pool[0] ?? null;
}

/** The stops that have a map: every train stop, and each bus stop once its timetable has the paths buses come in by. */
const mapStopsOf = (stops: CommuteStop[], buses: Record<string, StopTimetable | null>) =>
  stops.filter((s) => s.kind === 'train' || !!buses[s.stopId]?.approach?.length);

/** Keeps a set of stops fresh while `active`: live trains every 30s, bus timetable extracts in place. */
function useCommuteRefresh(stops: CommuteStop[], active: boolean, realtime = false, watching = true) {
  // Which stops are worth asking about depends on where you are: keep the position about a minute fresh.
  useKeepFixFresh(active, useNow());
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
    // The closer the next train, the faster its board is asked about (30 s → 20 s → 10 s), within a shared request budget.
    const tick = () => pollStops(trainsRef.current, watching, (stop, maxAge) => void refreshTrains(stop, maxAge));
    // A beat after landing, so the cards' first fetches don't all fire in the settle frame.
    const first = setTimeout(tick, SETTLE_DELAY.commute);
    const id = setInterval(tick, BEAT_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [active, trainsKey, watching]);

  useEffect(() => {
    if (!active) return;
    // Train stations too: the timetable is what the trains fall back to when Transperth's live board can't be had.
    if (busKey || trainsKey) void ensureTimetable();
  }, [active, busKey, trainsKey]);

  // Realtime buses (opt-in, experimental): the stops on screen, every ~20 s, backing off by itself on errors.
  useEffect(() => {
    if (!active || !realtime || !busKey) return;
    const tick = () => pollStops(busRef.current, watching, (stop, maxAge) => void refreshBusLive(stop, maxAge));
    const first = setTimeout(tick, SETTLE_DELAY.commute);
    const id = setInterval(tick, BEAT_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [active, realtime, busKey, watching]);

  // Service alerts: checked when the card is on screen, and every few minutes after (it only asks Transperth every 15).
  // Only while you're within walking distance of one of the card's stops: no point asking about a line you can't get to.
  const anyStops = stops.length > 0;
  const stopsRef = useRef(stops);
  useEffect(() => {
    stopsRef.current = stops;
  });
  useEffect(() => {
    if (!active || !anyStops) return;
    const check = () => {
      const buses = useCommuteStore.getState().buses;
      if (stopsRef.current.some((s) => isNearStop(s, buses))) void refreshAlerts();
    };
    const first = setTimeout(check, SETTLE_DELAY.commute);
    const id = setInterval(check, 5 * 60_000);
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
  const stops = visibleStops(data);
  const groups = data.groups ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const appActive = useAppActive();
  const active = appActive && (onRoot || fullscreen);
  const open = expanded || fullscreen;
  // One clock for all the card's text, collapsed or open, so the same departure always reads the same: every few seconds
  // while it's in view (not every second - only the maps animate, and they keep their own per-second clock).
  const minute = useNow();
  const now = Math.max(useNowEvery(active, TEXT_TICK_MS), minute);
  // Just the live departures: the timetable's busy flag and travel times don't concern this body.
  const trains = useCommuteStore((s) => s.trains);
  const buses = useCommuteStore((s) => s.buses);
  const alertList = useCommuteStore((s) => s.alerts);
  const busLive = useCommuteStore((s) => s.busLive);
  const railStops = useCommuteStore((s) => s.railStops);
  // Switching live trains off or on re-draws the card (its times come from a different place).
  usePollingStore((s) => s.liveTrains);
  const state = useMemo(() => ({ trains, buses, alerts: alertList, busLive, railStops }), [trains, buses, alertList, busLive, railStops]);
  const shown = open ? stops : stops.slice(0, COLLAPSED_STOPS);
  const eachMap = data.mapLayout === 'each';
  const mapStops = open && data.map !== false ? mapStopsOf(stops, buses) : [];
  // Start on the stop closest to you (of the ones on this card): its own fix request, shared with every other card that wants
  // a position, about once a minute; the card re-draws only when the closest stop changes.
  const wantsNearest = open && data.map !== false && !eachMap && data.nearest === true;
  const closestId = useLocationStore((s) => (wantsNearest ? closestStopId(s.fix, mapStops, buses) : null));
  useEffect(() => {
    if (wantsNearest && active) void currentFix({ maxAgeMs: 90_000, accuracyM: 1000 });
  }, [wantsNearest, active, minute]);
  // Coming back to the card (or opening it), the carousel starts on that stop. Swiping elsewhere sticks until you leave and come back.
  const entered = active && open;
  useEffect(() => {
    if (entered && wantsNearest && closestId) useRootStore.getState().updateCardData(card.id, { watch: closestId });
  }, [entered, wantsNearest, closestId, card.id]);
  const watch = mapStops.length > 0 ? watchedStop(data, mapStops) : null;
  const realtime = busRealtimeOn(data);
  const watchStop = (id: string) => {
    if (id !== data.watch) useRootStore.getState().updateCardData(card.id, { watch: id });
  };
  // Only what's on the card (and the watched station's map): a collapsed card doesn't fetch the stops it hides.
  // The faster near-departure pace is for a card that's open (expanded or full screen) while you're on Root; collapsed, it keeps the base rate.
  useCommuteRefresh(watch && !shown.includes(watch) ? [...shown, watch] : shown, active, busRealtimeOn(data), open);

  if (stops.length === 0) {
    return (
      <View style={styles.gap}>
        {header}
        {groups.length > 1 ? <GroupTabs card={card} /> : null}
        <Text style={[styles.empty, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          {groups.length > 0 ? 'No stops in this group yet - add one in this card’s settings.' : 'Add a train station or bus stop in this card’s settings.'}
        </Text>
      </View>
    );
  }

  const ride = activeRide(data, now);

  return (
    <View style={styles.gap}>
      {header}
      {ride ? <RideBanner cardId={card.id} ride={ride} now={now} /> : null}
      {groups.length > 1 ? <GroupTabs card={card} /> : null}
      {watch && !eachMap ? (
        <View>
          <MapCarousel
            stops={mapStops}
            current={watch.id}
            onChange={watchStop}
            state={state}
            now={now}
            height={fullscreen ? 300 : 190}
            ticking={active}
          />
          <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.medium }]}>
            {watch.kind === 'train'
              ? `Trains coming to ${stationLabel(watch.station)} · arrows show which way${watch.towards ? `, faded ones aren't going to ${stationLabel(watch.towards)}` : ''} · minutes until they get there · dashed ones have just left`
              : `Buses due at ${watch.name} · placed from the ${busRealtimeOn(data) ? 'timetable and Transperth’s tracking where available' : 'timetable, so approximate'} · route and minutes until they get there · dashed ones have just left`}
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
          realtime={realtime}
          onRefresh={() => manualRefresh(shown, realtime)}
          mapped={!eachMap && watch && mapStops.length > 1 && stop.id === watch.id ? true : false}
          onShowMap={!eachMap && watch && mapStops.length > 1 && mapStops.some((m) => m.id === stop.id) ? () => watchStop(stop.id) : undefined}
          map={eachMap && mapStops.some((m) => m.id === stop.id) ? <StopMap stop={stop} state={state} now={now} height={fullscreen ? 240 : 170} ticking={active} /> : undefined}
        />
      ))}
      {open && !ride ? <JourneyButton cardId={card.id} data={data} stop={shown[0]} /> : null}
      {open && !ride ? <BoardButton cardId={card.id} data={data} stops={shown} state={state} now={now} /> : null}
      {!open && stops.length > COLLAPSED_STOPS ? (
        <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.medium }]}>+{stops.length - COLLAPSED_STOPS} more</Text>
      ) : null}
    </View>
  );
}

/** For a journey of more than one leg (stops in order: start, interchanges, end): starts it from the first stop; each change follows by itself. */
function JourneyButton({ cardId, data, stop }: { cardId: string; data: CommuteData; stop: CommuteStop | undefined }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const legs = stop ? journeyLegs(data, stop) : [];
  if (!stop || legs.length < 2) return null;
  const places = [targetLabel(placeOfStop(legs[0].board)), ...legs.map((leg) => targetLabel(leg.to))];
  return (
    <PressableSurface
      material="inset"
      radius={16}
      style={styles.boardButton}
      onPress={() => {
        const result = startJourney(cardId, data, stop);
        if (result === true) haptics.confirm();
        else Alert.alert('Can’t start the journey', result);
      }}
    >
      <Route size={15} color={colors.accentText} />
      <Text style={[styles.detail, { color: colors.accentText, fontFamily: fonts.bold }]} numberOfLines={1}>
        {`I’ve started · ${places.join(' → ')}`}
      </Text>
    </PressableSurface>
  );
}

/** The leg you're on drawn solid, the legs still to come dashed. */
function JourneyStrip({ places, color }: { places: string[]; color: string }) {
  const fonts = useFontFamily();
  return (
    <View style={styles.strip}>
      {places.map((place, i) => (
        <Fragment key={`${i}:${place}`}>
          {i > 0 ? (
            <View style={styles.stripLine}>
              <Svg height={4} width="100%">
                <Line x1="0" y1="2" x2="100%" y2="2" stroke={color} strokeWidth={2} strokeLinecap="round" strokeDasharray={i === 1 ? undefined : '4 4'} />
              </Svg>
            </View>
          ) : null}
          <View style={styles.stripNode}>
            <View style={[styles.stripDot, { borderColor: color, backgroundColor: i <= 1 ? color : 'transparent' }]} />
            <Text style={[styles.stripLabel, { color, fontFamily: fonts.medium }]} numberOfLines={1}>
              {place}
            </Text>
          </View>
        </Fragment>
      ))}
    </View>
  );
}

/**
 * The stop alert's one button, at the bottom of the card: you're taken to be on the train or bus that's leaving first (the one at
 * the platform or stand now), whichever of the card's stops it's from. Needs a get-off place set for that stop's group.
 */
function BoardButton({ cardId, data, stops, state, now }: { cardId: string; data: CommuteData; stops: CommuteStop[]; state: Parameters<typeof upcomingFor>[1]; now: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  let pick: { stop: CommuteStop; row: Upcoming; target: AlertTarget } | null = null;
  for (const stop of stops) {
    const target = alertTargetOf(data, stop);
    if (!target) continue;
    const row = upcomingFor(stop, state, now, EXPANDED_ROWS).find((r) => (r.train ? !r.train.cancelled && !r.train.notListed : stop.kind === 'bus'));
    if (row && (!pick || row.time < pick.row.time)) pick = { stop, row, target };
  }
  if (!pick) return null;
  const { stop, row, target } = pick;
  return (
    <PressableSurface
      material="inset"
      radius={16}
      style={styles.boardButton}
      onPress={() => {
        const result = startRide(cardId, stop, row);
        if (result === true) haptics.confirm();
        else Alert.alert('Can’t set that alert', result);
      }}
    >
      <BellRing size={15} color={colors.accentText} />
      <Text style={[styles.detail, { color: colors.accentText, fontFamily: fonts.bold }]} numberOfLines={1}>
        {`I’m on the ${row.kind === 'train' ? 'train' : 'bus'} · tell me at ${targetLabel(target)}`}
      </Text>
    </PressableSurface>
  );
}

/**
 * The card's groups as tabs ("To work", "From work"): tap one to show its stops; hold one for its menu - rename it, delete it
 * (its stops move to the first group left), or spin it off to a Commute card of its own (or onto another Commute card).
 */
function GroupTabs({ card }: { card: RootCard }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const data = card.data as CommuteData;
  const groups = data.groups ?? [];
  const active = activeGroupOf(data)?.id ?? '';
  const [menu, setMenu] = useState<number | null>(null);
  const patch = (next: Record<string, unknown>) => useRootStore.getState().updateCardData(card.id, next);

  const rename = (at: number, name: string) => patch({ groups: groups.map((g, i) => (i === at ? { ...g, name } : g)) });
  const remove = (at: number) => {
    const next = groups.filter((_, i) => i !== at);
    patch({ groups: next.length ? next : undefined, activeGroup: next[0]?.id ?? null });
  };
  const confirmRemove = (at: number) =>
    Alert.alert(`Delete “${groups[at].name}”?`, 'The group goes; its stops move to the first group left.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove(at) },
    ]);
  const spinOff = (at: number, target: string | null) => {
    const group = groups[at];
    const moved = (data.stops ?? []).filter((s) => groupOf(data, s)?.id === group.id);
    const left = (data.stops ?? []).filter((s) => groupOf(data, s)?.id !== group.id);
    const rest = groups.filter((_, i) => i !== at);
    patch({ stops: left, groups: rest.length ? rest : undefined, activeGroup: rest[0]?.id ?? null });
    const store = useRootStore.getState();
    const other = target ? store.cards.find((c) => c.id === target) : null;
    if (!other) {
      store.addCard('commute', { name: group.name, stops: moved.map((s) => ({ ...s, group: undefined })) });
      return;
    }
    // Onto another Commute card as a group of its own: that card's stops are grouped first if they weren't.
    const there = other.data as CommuteData;
    const hadGroups = (there.groups ?? []).length > 0;
    const base = hadGroups ? { id: newId(), name: group.name } : { id: newId(), name: 'Group 1' };
    const second = { id: newId(), name: group.name };
    const existing = (there.stops ?? []).map((s) => (hadGroups ? s : { ...s, group: base.id }));
    store.updateCardData(other.id, {
      groups: hadGroups ? [...(there.groups ?? []), second] : [base, second],
      stops: [...existing, ...moved.map((s) => ({ ...s, group: second.id }))],
      activeGroup: second.id,
    });
  };

  return (
    <>
      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {groups.map((g, index) => {
          const on = g.id === active;
          return (
            <Holdable
              key={g.id}
              onHold={() => {
                haptics.confirm();
                setMenu(index);
              }}
            >
              <Pressable
                onPress={() => {
                  // Tapping the group you're already on pulls out its menu.
                  if (on) {
                    haptics.confirm();
                    setMenu(index);
                    return;
                  }
                  haptics.select();
                  patch({ activeGroup: g.id });
                }}
                style={[styles.tab, { backgroundColor: on ? colors.accent : colors.border + '66' }]}
              >
                <Text style={[styles.tabText, { color: on ? colors.accentInk : colors.textMuted, fontFamily: on ? fonts.bold : fonts.medium }]} numberOfLines={1}>
                  {g.name}
                </Text>
              </Pressable>
            </Holdable>
          );
        })}
      </ScrollView>
      <PageMenu
        key={menu ?? -1}
        label={menu === null ? '' : (groups[menu]?.name ?? '')}
        noun="group"
        only={groups.length < 2}
        visible={menu !== null}
        targets={menu === null ? [] : useRootStore.getState().cards.filter((c) => c.type === 'commute' && c.id !== card.id).map((c) => ({ id: c.id, label: String((c.data as CommuteData).name ?? '').trim() || 'Commute' }))}
        onClose={() => setMenu(null)}
        onRename={menu === null ? undefined : (name) => rename(menu, name)}
        onDelete={() => menu !== null && confirmRemove(menu)}
        onSpinOff={menu === null ? undefined : (target) => spinOff(menu, target)}
      />
    </>
  );
}

/** One stop's map: trains on their line, or the buses due on their way in. */
const StopMap = memo(function StopMap({ stop, state, now, height, still = false, ticking = true }: { stop: CommuteStop; state: Pick<CommuteState, 'trains' | 'buses' | 'alerts' | 'busLive' | 'railStops'>; now: number; height: number; /** Off screen (a neighbour in the carousel): placed at each tick, not animated, and no per-second redraw. */ still?: boolean; /** The card is in view: the map keeps its own per-second clock (the card's text doesn't). */ ticking?: boolean }) {
  // Where things are is worked out on the 5 s tick, so the per-second clock doesn't redo it; the minute labels
  // read the live clock instead, so the map and the card's text always say the same.
  const seconds = useNowSeconds(ticking && !still);
  const live = Math.max(seconds, now);
  const at = Math.floor(live / MAP_TICK_MS) * MAP_TICK_MS;
  const data = useMemo(() => {
    if (stop.kind === 'train') {
      return { kind: 'train' as const, departures: trainBoard(stop, state, at).departures.filter((d) => !d.notListed), left: trainsLeft(stop, state, at) };
    }
    const table = state.buses[stop.stopId];
    return table ? { kind: 'bus' as const, table, rows: upcomingFor(stop, state, at, 10), left: busesLeft(stop, state, at) } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stop, state.trains, state.buses, state.alerts, state.busLive, state.railStops, at]);
  if (!data) return null;
  const clock = still ? at : live;
  if (data.kind === 'train' && stop.kind === 'train') {
    return <RailMap line={stop.line} station={stop.station} towards={stop.towards} departures={data.departures} left={data.left} now={at} clock={clock} height={height} zoom={stop.zoom} still={still} />;
  }
  return data.kind === 'bus' ? <BusMap table={data.table} rows={data.rows} left={data.left} now={at} clock={clock} height={height} zoom={stop.zoom} still={still} /> : null;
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
  ticking,
}: {
  stops: CommuteStop[];
  current: string;
  onChange: (id: string) => void;
  state: Pick<CommuteState, 'trains' | 'buses' | 'alerts' | 'busLive' | 'railStops'>;
  now: number;
  height: number;
  ticking: boolean;
}) {
  const colors = useColors();
  const scroller = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const index = Math.max(0, stops.findIndex((s) => s.id === current));
  const stopsKey = stops.map((s) => s.id).join(',');
  // Where the carousel sits, so a swipe that ends on the current map (or a tap that moves it) isn't answered twice.
  const settled = useRef(index);
  // Where the scroller really is: whatever moved the card's idea of the current stop (the nearest-stop pick, a group switch, the
  // list of mapped stops growing as timetables load), the map shown always matches it - checked against this, not assumed.
  const offsetX = useRef(0);
  // The maps either side draw a moment after the one in view, so opening the card isn't three maps' work at once.
  const [neighbours, setNeighbours] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setNeighbours(true), 450);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (width === 0) return;
    const want = index * width;
    const wasAt = settled.current;
    settled.current = index;
    if (Math.abs(offsetX.current - want) < 1) return;
    scroller.current?.scrollTo({ x: want, animated: wasAt !== index && Math.abs(offsetX.current - want) < width * 1.5 });
  }, [index, width, stopsKey]);

  const onLayout = (e: LayoutChangeEvent) => {
    const next = e.nativeEvent.layout.width;
    if (next === width) return;
    setWidth(next);
    offsetX.current = index * next;
    scroller.current?.scrollTo({ x: index * next, animated: false });
  };

  const onSwiped = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width === 0) return;
    offsetX.current = e.nativeEvent.contentOffset.x;
    const at = Math.min(stops.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width)));
    if (at === settled.current) return;
    settled.current = at;
    haptics.select();
    onChange(stops[at].id);
  };

  if (stops.length === 1) {
    return <StopMap stop={stops[0]} state={state} now={now} height={height} ticking={ticking} />;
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
        onScroll={(e) => {
          offsetX.current = e.nativeEvent.contentOffset.x;
        }}
        scrollEventThrottle={64}
      >
        {stops.map((stop, i) => (
          <View key={stop.id} style={{ width: width || '100%', height }}>
            {i === index || (neighbours && Math.abs(i - index) <= 1) ? (
              <StopMap stop={stop} state={state} now={now} height={height} still={i !== index} ticking={ticking} />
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

/** The stop alert while you're riding: where to get off, when, and how that was worked out. Tap the cross to end it. */
function RideBanner({ cardId, ride, now }: { cardId: string; ride: Ride; now: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Surface material="accent" radius={18} style={styles.ride}>
      <BellRing size={18} color={colors.accentInk} />
      <View style={styles.rideText}>
        <Text style={[styles.rideTitle, { color: colors.accentInk, fontFamily: fonts.bold }]} numberOfLines={2}>
          {rideHeadline(ride, now)}
        </Text>
        <Text style={[styles.rideSub, { color: colors.accentInk, fontFamily: fonts.medium }]} numberOfLines={2}>
          {`${ride.check?.state === 'done' ? '' : '~'}${formatClock(ride.arriveAt)} · ${rideBasis(ride)}`}
        </Text>
        {ride.next?.length ? <JourneyStrip places={[stationLabel(ride.from), stationLabel(ride.to), ...ride.next]} color={colors.accentInk} /> : null}
      </View>
      <Pressable
        hitSlop={8}
        onPress={() => {
          haptics.tick();
          endRide(cardId);
        }}
      >
        <X size={18} color={colors.accentInk} />
      </Pressable>
    </Surface>
  );
}

function StopBlock({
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
  // With the board empty: what Transperth says is wrong with the line, and when the timetable says the next train is.
  const disruption = useCommuteStore((state) => (stop.kind === 'train' ? lineDisruption(stop, state.alerts, now) : null))?.title ?? null;
  const nextTrain = useCommuteStore((state) => (stop.kind === 'train' ? nextScheduledTrain(stop, state, now) : null));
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
    if (onRefresh()) haptics.confirm();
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
          haptics.select();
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

type SectionId = 'stops' | 'display' | 'data' | 'leave' | 'schedule' | 'stopalert';

/** A settings section: a header row with a one-line summary; tap to open (one at a time) - keeps the long list short. */
function Section({ title, summary, open, onToggle, children }: { title: string; summary: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={[styles.section, { borderTopColor: colors.border }]}>
      <Pressable style={styles.sectionHead} onPress={onToggle} hitSlop={4}>
        <View style={styles.sectionTitles}>
          <Text style={[styles.sectionTitle, { color: colors.text, fontFamily: fonts.bold }]}>{title}</Text>
          {!open ? (
            <Text style={[styles.sectionSummary, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
              {summary}
            </Text>
          ) : null}
        </View>
        {open ? <ChevronUp size={18} color={colors.textMuted} /> : <ChevronDown size={18} color={colors.textMuted} />}
      </Pressable>
      {open ? <View style={styles.sectionBody}>{children}</View> : null}
    </View>
  );
}

function CommuteSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as CommuteData;
  const stops = data.stops ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const [adding, setAdding] = useState<'train' | 'bus' | null>(null);
  const [section, setSection] = useState<SectionId | null>('stops');
  const stopBeeps = useUiStore((s) => s.stopBeeps);
  const toggle = (id: SectionId) => setSection((now) => (now === id ? null : id));
  const [editingGroup, setEditingGroup] = useState<string | null>(null);
  const groups = data.groups ?? [];
  const watch = watchedStop(data);
  const timetable = useCommuteStore((s) => s.timetable);
  const polling = usePollingStore();
  const clock = useNow();

  const setStops = (next: CommuteStop[]) => {
    update({ stops: next });
    // After the store has the new list (it's read from there).
    setTimeout(() => void ensureTimetable(), 0);
  };
  const add = (stop: CommuteStop) => {
    haptics.tick();
    // Into the group being shown, so adding while looking at "From work" puts it there.
    setStops([...stops, groups.length > 0 ? { ...stop, group: activeGroupOf(data)?.id } : stop]);
    setAdding(null);
  };
  /** Where each stop's row and each group's block sit in the list (for working out where a dragged stop was dropped). Rows are relative to their group. */
  const rowBox = useRef<Record<string, { y: number; h: number }>>({});
  const groupBox = useRef<Record<string, { y: number; h: number }>>({});
  /** The stops with one taken out and put into `groupId` as its `index`th (the list order is the order shown within a group). */
  const placeStop = (id: string, groupId: string | undefined, index: number): CommuteStop[] => {
    const stop = stops.find((s) => s.id === id);
    if (!stop) return stops;
    const rest = stops.filter((s) => s.id !== id);
    const mates = rest.filter((s) => (groups.length ? groupOf(data, s)?.id === groupId : true));
    const moved = groups.length ? { ...stop, group: groupId } : stop;
    const before = mates[index];
    const at = before ? rest.indexOf(before) : mates.length > 0 ? rest.indexOf(mates[mates.length - 1]) + 1 : rest.length;
    return [...rest.slice(0, at), moved, ...rest.slice(at)];
  };
  /** Moves a stop one place up or down in its group; past the top or bottom it crosses into the group above or below. */
  const moveStop = (id: string, by: -1 | 1) => {
    const stop = stops.find((s) => s.id === id);
    if (!stop) return;
    const own = groupOf(data, stop)?.id;
    const mates = stops.filter((s) => (groups.length ? groupOf(data, s)?.id === own : true));
    const at = mates.findIndex((s) => s.id === id);
    const other = mates[at + by];
    if (other) {
      haptics.tick();
      const next = [...stops];
      const a = next.findIndex((s) => s.id === id);
      const b = next.findIndex((s) => s.id === other.id);
      [next[a], next[b]] = [next[b], next[a]];
      setStops(next);
      return;
    }
    const target = groups[groups.findIndex((g) => g.id === own) + by];
    if (!groups.length || !target) return;
    haptics.tick();
    const into = stops.filter((s) => groupOf(data, s)?.id === target.id);
    setStops(placeStop(id, target.id, by < 0 ? into.length : 0));
  };
  /** A stop dragged `dy` px from where it was: dropped into whichever group, and between whichever stops, it landed on. */
  const dropStop = (id: string, dy: number) => {
    const stop = stops.find((s) => s.id === id);
    const row = rowBox.current[id];
    if (!stop || !row) return;
    const own = groups.length ? groupOf(data, stop)?.id : undefined;
    const center = (own ? (groupBox.current[own]?.y ?? 0) : 0) + row.y + row.h / 2 + dy;
    let target = own;
    if (groups.length) {
      let nearest = Infinity;
      for (const g of groups) {
        const box = groupBox.current[g.id];
        if (!box) continue;
        const gap = center < box.y ? box.y - center : center > box.y + box.h ? center - (box.y + box.h) : 0;
        if (gap < nearest) {
          nearest = gap;
          target = g.id;
        }
      }
    }
    const base = target ? (groupBox.current[target]?.y ?? 0) : 0;
    const others = stops.filter((s) => s.id !== id && (groups.length ? groupOf(data, s)?.id === target : true));
    const index = others.filter((s) => {
      const box = rowBox.current[s.id];
      return box ? base + box.y + box.h / 2 < center : false;
    }).length;
    const wasAt = stops.filter((s) => (groups.length ? groupOf(data, s)?.id === own : true)).findIndex((s) => s.id === id);
    if (target === own && index === wasAt) return;
    haptics.tick();
    setStops(placeStop(id, target, index));
  };
  const setGroups = (next: CommuteGroup[], patch: Record<string, unknown> = {}) => update({ groups: next.length ? next : undefined, ...patch });
  const newGroup = (): CommuteGroup => ({ id: newId(), name: `Group ${groups.length + 1}` });
  /** The first time: two groups, with everything so far in the first. */
  const startGroups = () => {
    haptics.tick();
    const first = { id: newId(), name: 'Group 1' };
    const second = { id: newId(), name: 'Group 2' };
    update({ groups: [first, second], activeGroup: first.id, stops: stops.map((s) => ({ ...s, group: first.id })) });
  };
  const moveGroup = (id: string, by: -1 | 1) => {
    const at = groups.findIndex((g) => g.id === id);
    if (at + by < 0 || at + by >= groups.length) return;
    haptics.tick();
    const next = [...groups];
    [next[at], next[at + by]] = [next[at + by], next[at]];
    setGroups(next);
  };
  const removeGroup = (id: string) => {
    haptics.tick();
    const next = groups.filter((g) => g.id !== id);
    // Its stops go to the first group left (or stay in a plain list once no groups remain).
    setGroups(next, { activeGroup: next[0]?.id ?? null });
    setEditingGroup(null);
  };
  const stopRow = (stop: CommuteStop, list: CommuteStop[]) => (
    <StopSetting
      key={stop.id}
      stop={stop}
      groups={groups}
      groupId={groupOf(data, stop)?.id}
      // At the very top or bottom of the card the arrows have nowhere to go; between groups they cross over.
      first={list[0]?.id === stop.id && (groups.length === 0 || groupOf(data, stop)?.id === groups[0]?.id)}
      last={list[list.length - 1]?.id === stop.id && (groups.length === 0 || groupOf(data, stop)?.id === groups[groups.length - 1]?.id)}
      onMove={(by) => moveStop(stop.id, by)}
      onDrop={(dy) => dropStop(stop.id, dy)}
      onBox={(y, h) => {
        rowBox.current[stop.id] = { y, h };
      }}
      onChange={(next) => setStops(stops.map((s) => (s.id === stop.id ? next : s)))}
      onRemove={() => setStops(stops.filter((s) => s.id !== stop.id))}
    />
  );
  const mapSummary = data.map === false ? 'Map off' : `Map on · ${data.mapLayout === 'each' ? 'under each stop' : data.nearest ? 'carousel, starts nearest' : 'carousel'}`;
  const realtime = busRealtimeOn(data);

  return (
    <>
      <Section
        title="Stops"
        summary={stops.length === 0 ? 'None yet' : `${stops.length} ${stops.length === 1 ? 'stop' : 'stops'}${groups.length ? ` · ${groups.length} groups` : ''}`}
        open={section === 'stops'}
        onToggle={() => toggle('stops')}
      >
        {groups.length === 0 ? stops.map((stop) => stopRow(stop, stops)) : null}
        {groups.map((group, gi) => {
          const members = stops.filter((s) => groupOf(data, s)?.id === group.id);
          const editing = editingGroup === group.id;
          return (
            <View
              key={group.id}
              onLayout={(e) => {
                groupBox.current[group.id] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height };
              }}
            >
              <SettingRow label={`${group.name} · ${members.length}`}>
                <SmallButton disabled={gi === 0} onPress={() => moveGroup(group.id, -1)}>
                  <ChevronUp size={16} color={colors.text} />
                </SmallButton>
                <SmallButton disabled={gi === groups.length - 1} onPress={() => moveGroup(group.id, 1)}>
                  <ChevronDown size={16} color={colors.text} />
                </SmallButton>
                <SmallButton selected={editing} onPress={() => setEditingGroup(editing ? null : group.id)}>
                  <Pencil size={15} color={editing ? colors.accentInk : colors.text} />
                </SmallButton>
              </SettingRow>
              {editing ? (
                <>
                  <TextSetting label="Name" value={group.name} placeholder="To work, From work…" onSave={(name) => setGroups(groups.map((g) => (g.id === group.id ? { ...g, name: name || g.name } : g)))} />
                  <SettingRow label="Delete this group">
                    <SmallButton onPress={() => removeGroup(group.id)}>
                      <X size={16} color={colors.text} />
                    </SmallButton>
                  </SettingRow>
                </>
              ) : null}
              {members.map((stop) => stopRow(stop, members))}
            </View>
          );
        })}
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
          <SmallButton onPress={groups.length === 0 ? startGroups : () => setGroups([...groups, newGroup()])}>
            <View style={styles.buttonRow}>
              <Plus size={15} color={colors.text} />
              <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>{groups.length === 0 ? 'Groups' : 'Group'}</Text>
            </View>
          </SmallButton>
        </SettingRow>
        {adding === 'train' ? <TrainPicker onPick={add} /> : null}
        {adding === 'bus' ? <BusPicker onPick={add} /> : null}
        {groups.length === 0 && stops.length > 0 ? (
          <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>Groups split a card into tabs, like “To work” and “From work”.</Text>
        ) : null}
      </Section>

      {stops.length > 0 ? (
        <>
          <Section title="Map" summary={mapSummary} open={section === 'display'} onToggle={() => toggle('display')}>
            <SettingRow label="Show the map">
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
            {data.map !== false && data.mapLayout !== 'each' ? (
              <SettingRow label="Start on nearest stop">
                <SmallButton
                  selected={data.nearest === true}
                  onPress={() => {
                    const on = data.nearest !== true;
                    update({ nearest: on });
                    // Turning it on is the moment to ask, if Leaf may not know where you are yet.
                    if (on) void hasLocationPermission().then((ok) => (ok ? null : askForLocation()));
                  }}
                >
                  <Text style={[styles.buttonLabel, { color: data.nearest === true ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                    {data.nearest === true ? 'On' : 'Off'}
                  </Text>
                </SmallButton>
              </SettingRow>
            ) : null}
            {data.map !== false && stops.length > 1 && data.mapLayout !== 'each' ? (
              <ChipRow label="Watch">
                {orderedStops(data).map((s) => (
                  <Chip key={s.id} label={stopTitle(s)} selected={watch?.id === s.id} onPress={() => update({ watch: s.id })} icon={Eye} />
                ))}
              </ChipRow>
            ) : null}
          </Section>

          <Section
            title="Transperth"
            summary={`${polling.liveTrains ? `Live trains · ${POLL_MODES[polling.mode].label.toLowerCase()}` : 'Live trains off'}${timetable.hasData ? ` · timetable checked ${agoLong(clock - timetable.syncedAt)}` : ' · timetable not downloaded'}`}
            open={section === 'data'}
            onToggle={() => toggle('data')}
          >
            <SettingRow label="Live trains">
              <SmallButton selected={polling.liveTrains} onPress={() => polling.setLiveTrains(!polling.liveTrains)}>
                <Text style={[styles.buttonLabel, { color: polling.liveTrains ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{polling.liveTrains ? 'On' : 'Off · timetable'}</Text>
              </SmallButton>
            </SettingRow>
            {polling.liveTrains ? (
              <>
                <ChipRow label="Check every">
                  {(Object.keys(POLL_MODES) as PollMode[]).map((mode) => (
                    <Chip key={mode} label={`${POLL_MODES[mode].label} · ${POLL_MODES[mode].baseMs / 1000}s`} selected={polling.mode === mode} onPress={() => polling.setMode(mode)} />
                  ))}
                </ChipRow>
                <SettingRow label="Only stops near me">
                  <SmallButton
                    selected={polling.nearOnly}
                    onPress={() => {
                      const on = !polling.nearOnly;
                      polling.setNearOnly(on);
                      if (on) void hasLocationPermission().then((ok) => (ok ? null : askForLocation()));
                    }}
                  >
                    <Text style={[styles.buttonLabel, { color: polling.nearOnly ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{polling.nearOnly ? 'On' : 'Off'}</Text>
                  </SmallButton>
                </SettingRow>
                <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
                  {polling.nearOnly
                    ? 'Leaf only asks Transperth for live times at the stops and stations you could walk to - not ones you’re nowhere near. Those show the timetable instead, marked “not live updating”, and you can still tap their status line to refresh by hand. It uses your location while the app is open; without it, every stop updates as usual.'
                    : 'Every stop on your cards is asked about, wherever you are.'}
                </Text>
                {polling.nearOnly ? (
                  <ChipRow label="Walking distance">
                    {NEAR_RADII_M.map((m) => (
                      <Chip key={m} label={m < 1000 ? `${m} m · ${Math.round(m / 80)} min` : `${m / 1000} km · ${Math.round(m / 80)} min`} selected={polling.radiusM === m} onPress={() => polling.setRadiusM(m)} />
                    ))}
                  </ChipRow>
                ) : null}
                <SettingRow label="Rest between trains">
                  <SmallButton selected={polling.rest} onPress={() => polling.setRest(!polling.rest)}>
                    <Text style={[styles.buttonLabel, { color: polling.rest ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{polling.rest ? 'On' : 'Off'}</Text>
                  </SmallButton>
                </SettingRow>
                <SettingRow label="Faster as a train nears">
                  <SmallButton selected={polling.boost} onPress={() => polling.setBoost(!polling.boost)}>
                    <Text style={[styles.buttonLabel, { color: polling.boost ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{polling.boost ? 'On' : 'Off'}</Text>
                  </SmallButton>
                </SettingRow>
              </>
            ) : null}
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              {`These apply to every TransTrack card. ${polling.nearOnly ? `Live times are only asked for stops and stations within ${polling.radiusM < 1000 ? `${polling.radiusM} m` : `${polling.radiusM / 1000} km`} of you (the rest show the timetable), and only while Leaf can see where you are. ` : ''}Leaf asks Transperth about each station every ${POLL_MODES[polling.mode].baseMs / 1000} s${polling.rest ? ', less often (every 3 to 5 minutes) while the timetable says nothing is due for a while' : ''}${polling.boost ? ', and faster as a train gets close while a card is open on Root' : ''}. It never makes more than ${POLL_MODES[polling.mode].perMinute} requests a minute in all. Transperth limits how often it can be asked; when it says it’s busy Leaf waits, and shows the timetable meanwhile.`}
            </Text>
            {BUS_LIVE_SOURCE_ENABLED ? (
              <>
                <SettingRow label="Realtime buses (experimental)">
                  <SmallButton selected={realtime} onPress={() => setBusRealtime(card.id, !realtime)}>
                    <Text style={[styles.buttonLabel, { color: realtime ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{realtime ? 'On' : 'Off'}</Text>
                  </SmallButton>
                </SettingRow>
                {realtime ? <BusLiveStatus /> : null}
              </>
            ) : null}
            <SettingRow label={timetable.busy ? 'Checking the timetable…' : 'Timetable'}>
              {timetable.busy ? (
                <ActivityIndicator size="small" color={colors.textMuted} />
              ) : (
                <SmallButton onPress={() => void ensureTimetable(false, true)}>
                  <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Check for updates</Text>
                </SmallButton>
              )}
            </SettingRow>
            <Text style={[styles.hint, { color: timetable.error ? colors.danger : colors.textMuted, fontFamily: fonts.regular }]}>
              {timetable.error ??
                (timetable.hasData
                  ? `Last checked ${agoLong(clock - timetable.syncedAt)}${timetable.checkedAt && clock - timetable.checkedAt < 3600_000 ? (timetable.updated ? ' · a newer timetable was downloaded' : ' · already the latest') : ''}. It sharpens train and bus times, and stands in when Transperth’s live times can’t be had. Checked by itself weekly.`
                  : 'Not downloaded yet - it downloads by itself (about 28 MB) once you have a train station or bus stop here.')}
            </Text>
          </Section>

          <Section title="Stop alert" summary={stopAlertSummary(data)} open={section === 'stopalert'} onToggle={() => toggle('stopalert')}>
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              A group is a journey: its stops, in order, are the start, the interchanges and the end. “I’ve started” on the card follows the whole thing - get off at each next stop, change, and on - or tap “I’m on this train” on a departure to alert for just that leg. Below, pick where to get off after the last stop (optional). Times come from the timetable, so nothing is polled, plus one live check shortly before the station two stops short. It shows as a live notification - there is no alarm.
            </Text>
            <SettingRow label="Two quiet beeps on headphones">
              <SmallButton selected={stopBeeps} onPress={() => useUiStore.getState().setStopBeeps(!stopBeeps)}>
                <Text style={[styles.buttonLabel, { color: stopBeeps ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{stopBeeps ? 'On' : 'Off'}</Text>
              </SmallButton>
            </SettingRow>
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              Shortly before your stop, two soft beeps - only when the sound is going to headphones, never the speaker. Off unless you turn it on.
            </Text>
            {(groups.length > 0 ? groups : [null]).map((group) => {
              const own = group ? orderedStops(data).filter((s) => groupOf(data, s)?.id === group.id) : (data.stops ?? []);
              const lines = [...new Set(own.filter((s): s is TrainStop => s.kind === 'train').map((s) => s.line))];
              const source = group ?? data;
              const chosen: AlertTarget | null = source.alertTarget ?? (source.alertStation ? { kind: 'train', line: '', station: source.alertStation } : null);
              const choose = (target: AlertTarget | null) => {
                if (group) update({ groups: groups.map((g) => (g.id === group.id ? { ...g, alertTarget: target ?? undefined, alertStation: undefined } : g)) });
                else update({ alertTarget: target ?? undefined, alertStation: undefined });
                // Its timetable is what says when a train or bus gets there.
                if (target?.kind === 'bus') void loadBusStops([target.stopId]);
                if (target) void ensureTimetable();
              };
              return <AlertTargetPicker key={group?.id ?? 'card'} label={group ? `${group.name} \u00b7 then get off at` : 'Then get off at'} chosen={chosen} startLine={lines[0] ?? null} onChoose={choose} />;
            })}
          </Section>

          <Section title="Leave alert" summary={data.leave?.enabled ? 'On' : 'Off'} open={section === 'leave'} onToggle={() => toggle('leave')}>
            <LeaveSettings card={card} data={data} update={update} />
          </Section>

          <Section title="Schedule" summary={scheduleSummary(data.schedule)} open={section === 'schedule'} onToggle={() => toggle('schedule')}>
            <ScheduleSettings data={data} update={update} />
          </Section>
        </>
      ) : null}

      <Text style={[styles.attribution, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Train times live from Transperth. Bus times come from Transperth’s timetable. {SPATIAL_DATA_CREDIT}.
      </Text>
    </>
  );
}

/** The system clock for a time of day: a real picker, not a list of hours. */
function pickClock(current: number, onPick: (minutes: number) => void) {
  const start = new Date();
  start.setHours(Math.floor(current / 60), current % 60, 0, 0);
  DateTimePickerAndroid.open({
    value: start,
    mode: 'time',
    is24Hour: false,
    onValueChange: (_event, date) => onPick(date.getHours() * 60 + date.getMinutes()),
  });
}

/**
 * This card's own week: which days it wakes (starts checking Transperth) and sleeps (stops, no polling, no live notification),
 * and at what times. On, it replaces Settings' idle sleep and wake-up time for this card - it only runs the days you need to go
 * somewhere. Turning the card on or off by hand sticks until the next wake or sleep time.
 */
function ScheduleSettings({ data, update }: { data: CommuteData; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const schedule: CommuteSchedule = data.schedule ?? emptySchedule();
  const days = daysOf(schedule);
  const save = (patch: Partial<CommuteSchedule>) => update({ schedule: { ...schedule, days, ...patch }, scheduleEdge: undefined });
  const setDay = (i: number, window: DayWindow | null) => save({ days: days.map((d, at) => (at === i ? window : d)) });
  const setWeekdays = () => save({ days: days.map((_, i) => (i >= 1 && i <= 5 ? (days[i] ?? DEFAULT_WINDOW) : null)) });
  // Monday's window, copied to the other days that are on.
  const monday = days[1];
  const labelStyle = [styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }];
  return (
    <>
      <SettingRow label="Wake and sleep by itself">
        <SmallButton selected={schedule.enabled} onPress={() => save({ enabled: !schedule.enabled })}>
          <Text style={[styles.buttonLabel, { color: schedule.enabled ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{schedule.enabled ? 'On' : 'Off'}</Text>
        </SmallButton>
      </SettingRow>
      {schedule.enabled ? (
        <>
          <ChipRow label="Quick set">
            <Chip label="Weekdays" onPress={setWeekdays} />
            <Chip label="Every day" onPress={() => save({ days: days.map((d) => d ?? DEFAULT_WINDOW) })} />
            <Chip label="Clear" onPress={() => save({ days: days.map(() => null) })} />
            {monday ? <Chip label="Copy Monday to all" onPress={() => save({ days: days.map((d) => (d ? { ...monday } : d)) })} /> : null}
          </ChipRow>
          {days.map((window, i) => (
            <SettingRow key={DAY_NAMES[i]} label={DAY_NAMES[i]}>
              {window ? (
                <>
                  <SmallButton onPress={() => pickClock(window.wake, (wake) => setDay(i, { wake, sleep: Math.max(window.sleep, wake + 15) }))}>
                    <Text style={labelStyle}>{clockLabel(window.wake)}</Text>
                  </SmallButton>
                  <Text style={[styles.buttonLabel, { color: colors.textFaint, fontFamily: fonts.regular }]}>to</Text>
                  <SmallButton onPress={() => pickClock(window.sleep, (sleep) => setDay(i, { wake: Math.min(window.wake, sleep - 15), sleep }))}>
                    <Text style={labelStyle}>{clockLabel(window.sleep)}</Text>
                  </SmallButton>
                </>
              ) : null}
              <SmallButton selected={!!window} onPress={() => setDay(i, window ? null : (monday ?? DEFAULT_WINDOW))}>
                <Text style={[styles.buttonLabel, { color: window ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{window ? 'On' : 'Off'}</Text>
              </SmallButton>
            </SettingRow>
          ))}
        </>
      ) : null}
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        {schedule.enabled
          ? 'On a day that is on, this card wakes at the first time (and starts asking Transperth) and sleeps at the second (it stops, with no polling or live notification). A day that is off stays asleep. This replaces Settings\u2019 idle sleep and wake-up time for this card. Turn the card on or off yourself and it stays that way until the next wake or sleep time.'
          : 'Turn this on to give this card its own week: wake it only on the days you need to go somewhere. Off, Settings\u2019 idle sleep and wake-up time apply as for other cards.'}
      </Text>
    </>
  );
}

/** One stop: a row to reorder it, tapping the pencil opens its details (group, direction, routes, zoom, remove). */
function StopSetting({
  stop,
  groups,
  groupId,
  first,
  last,
  onMove,
  onDrop,
  onBox,
  onChange,
  onRemove,
}: {
  stop: CommuteStop;
  groups: CommuteGroup[];
  groupId?: string;
  first: boolean;
  last: boolean;
  onMove: (by: -1 | 1) => void;
  /** Called with how far (px, vertically) the row was dragged when let go. */
  onDrop: (dy: number) => void;
  /** Reports the row's place in its list. */
  onBox: (y: number, h: number) => void;
  onChange: (next: CommuteStop) => void;
  onRemove: () => void;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const table = useCommuteStore((state) => (stop.kind === 'bus' ? state.buses[stop.stopId] : null));
  useEffect(() => {
    if (stop.kind === 'bus') void loadBusStops([stop.stopId]);
  }, [stop]);
  const label = stop.kind === 'train' ? `${stationLabel(stop.station)} · ${stop.line.replace(/ Line$/, '')}` : `${stop.name} (${stop.code})`;
  const zoomIndex = Math.max(0, MAP_ZOOMS.indexOf(stop.zoom ?? 1));

  // Hold the grip and drag the row to another place or group; letting go drops it there.
  const lift = useSharedValue(0);
  const dragging = useSharedValue(0);
  const drag = useMemo(
    () =>
      Gesture.Pan()
        .activateAfterLongPress(200)
        .onStart(() => {
          dragging.value = withTiming(1, { duration: 120 });
          runOnJS(haptics.tick)();
        })
        .onUpdate((event) => {
          lift.value = event.translationY;
        })
        .onEnd((event) => {
          runOnJS(onDrop)(event.translationY);
        })
        .onFinalize(() => {
          lift.value = 0;
          dragging.value = withTiming(0, { duration: 120 });
        }),
    [onDrop, lift, dragging],
  );
  const liftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: lift.value }, { scale: 1 + dragging.value * 0.02 }],
    opacity: 1 - dragging.value * 0.15,
    zIndex: dragging.value > 0 ? 10 : 0,
  }));

  return (
    <Animated.View style={liftStyle} onLayout={(e) => onBox(e.nativeEvent.layout.y, e.nativeEvent.layout.height)}>
      <SettingRow label={label}>
        <GestureDetector gesture={drag}>
          <View style={styles.grip} hitSlop={6}>
            <GripVertical size={16} color={colors.textMuted} />
          </View>
        </GestureDetector>
        <SmallButton disabled={first} onPress={() => onMove(-1)}>
          <ChevronUp size={16} color={colors.text} />
        </SmallButton>
        <SmallButton disabled={last} onPress={() => onMove(1)}>
          <ChevronDown size={16} color={colors.text} />
        </SmallButton>
        <SmallButton selected={open} onPress={() => setOpen((v) => !v)}>
          <Pencil size={15} color={open ? colors.accentInk : colors.text} />
        </SmallButton>
      </SettingRow>
      {open ? (
        <>
          {groups.length > 1 ? (
            <ChipRow label="Group">
              {groups.map((g) => (
                <Chip key={g.id} label={g.name} selected={g.id === groupId} onPress={() => onChange({ ...stop, group: g.id })} />
              ))}
            </ChipRow>
          ) : null}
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
          <SettingRow label="Remove this stop">
            <SmallButton onPress={onRemove}>
              <X size={16} color={colors.text} />
            </SmallButton>
          </SettingRow>
        </>
      ) : null}
    </Animated.View>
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
  // "By route": the bus's number on the sign, then one of the stops it serves.
  const [byRoute, setByRoute] = useState(false);
  const [route, setRoute] = useState<{ code: string; table: RouteTimetable | null } | 'loading' | null>(null);
  const [direction, setDirection] = useState(0);
  // Knows whether the timetable's there (search needs it).
  useEffect(() => {
    void ensureTimetable();
  }, []);

  useEffect(() => {
    if (!byRoute || !timetable.hasData || query.trim().length < 1) {
      setRoute(null);
      return;
    }
    let cancelled = false;
    const code = query.trim();
    // The first ask for a route reads the whole timetable (a few seconds), so wait for the typing to stop.
    const timer = setTimeout(() => {
      setRoute('loading');
      void getRouteTimetable(code).then((table) => {
        if (cancelled) return;
        setRoute({ code, table });
        setDirection(0);
      });
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, byRoute, timetable.hasData]);

  const directions = useMemo(() => (route && route !== 'loading' && route.table ? routeDirections(route.table) : []), [route]);

  useEffect(() => {
    if (byRoute || !timetable.hasData || query.trim().length < 2) {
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
  }, [query, byRoute, timetable.hasData]);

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
      <ChipRow label="Find by">
        <Chip label="Stop" selected={!byRoute} onPress={() => setByRoute(false)} />
        <Chip label="Route" selected={byRoute} onPress={() => setByRoute(true)} />
      </ChipRow>
      <Surface material="inset" radius={17} style={styles.search}>
        <Search size={15} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          autoCapitalize={byRoute ? 'characters' : 'none'}
          placeholder={byRoute ? 'Bus number, e.g. 950' : 'Stop number or street'}
          placeholderTextColor={colors.textFaint}
          autoCorrect={false}
          style={[styles.searchInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
      {byRoute && route === 'loading' ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
      {byRoute && route && route !== 'loading' && !route.table ? (
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>No bus route {route.code} in the timetable.</Text>
      ) : null}
      {byRoute && directions.length > 0 && route && route !== 'loading' && route.table ? (
        <>
          <Text style={[styles.hint, { color: colors.textMuted, fontFamily: fonts.regular }]}>
            Route {route.code}
            {route.table.names[0] ? ` · ${route.table.names[0]}` : ''}. Pick the stop to add: it shows just this route.
          </Text>
          <ChipRow label="Towards">
            {directions.map((d, i) => (
              <Chip key={d.headsign} label={d.headsign || 'Route'} selected={direction === i} onPress={() => setDirection(i)} />
            ))}
          </ChipRow>
          {(directions[direction] ?? directions[0]).stops.map((stop) => (
            <Pressable
              key={stop.stopId}
              onPress={() => onPick({ kind: 'bus', id: newId(), stopId: stop.stopId, code: stop.code, name: stop.name, routes: [route.code] })}
              style={({ pressed }) => [styles.result, { borderTopColor: colors.border }, pressed && { backgroundColor: colors.tilePressed }]}
            >
              <Text style={[styles.resultCode, { color: colors.accentText, fontFamily: fonts.bold }]}>{stop.code}</Text>
              <Text style={[styles.resultName, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
                {stop.name}
              </Text>
            </Pressable>
          ))}
        </>
      ) : null}
      {(byRoute ? [] : results).map((stop) => (
        <Pressable
          key={stop.id}
          onPress={() => onPick({ kind: 'bus', id: newId(), stopId: stop.id, code: stop.code, name: stop.name, routes: null })}
          style={({ pressed }) => [styles.result, { borderTopColor: colors.border }, pressed && { backgroundColor: colors.tilePressed }]}
        >
          <Text style={[styles.resultCode, { color: colors.accentText, fontFamily: fonts.bold }]}>{stop.code}</Text>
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
          <TextSetting label="From" value={alert.from} placeholder="Home address" onSave={(from) => set({ from })} />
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
          <TextSetting label="From time" value={alert.start} placeholder="07:00" onSave={(start) => set({ start })} width={90} />
          <TextSetting label="Until" value={alert.end} placeholder="09:00" onSave={(end) => set({ end })} width={90} />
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
  const now = Math.max(useNowEvery(appActive, TEXT_TICK_MS), minute);
  const trains = useCommuteStore((s) => s.trains);
  const buses = useCommuteStore((s) => s.buses);
  const busLive = useCommuteStore((s) => s.busLive);
  const railStops = useCommuteStore((s) => s.railStops);
  const state = useMemo(() => ({ trains, buses, busLive, railStops }), [trains, buses, busLive, railStops]);
  const slim = useUiStore((s) => s.slimPinned);
  // Follows you: the stop nearest to you, within walking distance (tap to move along - that holds until you're nearest to a different
  // stop). A stop being tracked live always shows; with no position (or nothing within walking distance), the stop you moved to, else the first.
  const stops = orderedStops(data);
  const fix = useLocationStore((s) => s.fix);
  const radiusM = usePollingStore((s) => s.radiusM);
  const nearestId = useMemo(() => {
    const id = closestStopId(fix, stops, buses);
    const stop = stops.find((s) => s.id === id);
    const metres = stop ? distanceToStop(stop, buses) : null;
    return id && metres != null && metres <= radiusM + Math.min(fix?.accuracy ?? 0, 1000) ? id : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix, buses, radiusM, data.stops, data.groups]);
  const tracked = stops.find((s) => isTracking(data, s.id, now));
  const nearStop = nearestId ? stops.find((s) => s.id === nearestId) : undefined;
  const chosen = data.pinFor === nearestId ? stops.find((s) => s.id === data.pin) : undefined;
  const stop = tracked ?? chosen ?? nearStop ?? stops.find((s) => s.id === data.pin) ?? stops[0] ?? null;
  useCommuteRefresh(stop ? [stop] : [], appActive, busRealtimeOn(data), false);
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
  const group = groupOf(data, stop)?.name;
  const heading = [named, group, stopTitle(stop)].filter(Boolean).join(' · ');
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
          update({ pin: stops[(position + 1) % stops.length].id, pinFor: nearestId });
        }}
        onLongPress={openCard}
      >
        <Icon size={slim ? 14 : 16} color={colors.accent} />
        {slim ? (
          // Slim: one line - the stop, then where the train is (or what's next).
          <Text style={[styles.pinnedText, styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
            <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{`${heading}  `}</Text>
            {stops.length > 1 ? <Text style={{ color: colors.textFaint }}>{`${position + 1}/${stops.length}  `}</Text> : null}
            <Text style={where ? { color: colors.accentText } : undefined}>{where ?? detail}</Text>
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
              <Text style={[styles.detail, { color: colors.accentText, fontFamily: fonts.medium }]} numberOfLines={2}>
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

/** Where to get off: any line and station, or a bus stop. */
function AlertTargetPicker({ label, chosen, startLine, onChoose }: { label: string; chosen: AlertTarget | null; startLine: string | null; onChoose: (target: AlertTarget | null) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [line, setLine] = useState<string | null>(chosen?.kind === 'train' && chosen.line ? chosen.line : startLine);
  const [busOpen, setBusOpen] = useState(false);
  return (
    <>
      <ChipRow label={label}>
        <Chip label="Off" selected={!chosen} onPress={() => { setBusOpen(false); onChoose(null); }} />
        {TRAIN_LINES.map((l) => (
          <Chip key={l} label={l.replace(/ Line$/, '')} selected={!busOpen && line === l} onPress={() => { setBusOpen(false); setLine(l); }} />
        ))}
        <Chip label={chosen?.kind === 'bus' ? `Bus stop \u00b7 ${chosen.name}` : 'Bus stop\u2026'} selected={busOpen || chosen?.kind === 'bus'} onPress={() => setBusOpen((v) => !v)} />
      </ChipRow>
      {!busOpen && line ? (
        <ChipRow label={`${line.replace(/ Line$/, '')} line station`}>
          {lineStations(line).map((st) => (
            <Chip
              key={st}
              label={stationLabel(st)}
              selected={chosen?.kind === 'train' && chosen.station === st}
              onPress={() => onChoose({ kind: 'train', line, station: st })}
            />
          ))}
        </ChipRow>
      ) : null}
      {busOpen ? (
        <BusPicker
          onPick={(stop) => {
            setBusOpen(false);
            onChoose({ kind: 'bus', stopId: stop.stopId, code: stop.code, name: stop.name });
          }}
        />
      ) : null}
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        {chosen ? `Alerting at ${targetLabel(chosen)}${chosen.kind === 'bus' ? ` (stop ${chosen.code})` : ''}.` : 'Pick a line then a station, or a bus stop.'}
      </Text>
    </>
  );
}

/** The stop alert section's one line: where it gets off, per group. */
function stopAlertSummary(data: CommuteData): string {
  const groups = data.groups ?? [];
  const labelOf = (d: { alertTarget?: AlertTarget; alertStation?: string }) => (d.alertTarget ? targetLabel(d.alertTarget) : d.alertStation ? stationLabel(d.alertStation) : null);
  const set = groups.length > 0 ? groups.filter((g) => labelOf(g)).map((g) => `${g.name}: ${labelOf(g)}`) : labelOf(data) ? [labelOf(data) as string] : [];
  return set.length > 0 ? set.join(' · ') : 'Off';
}

function summary(card: RootCard): string {
  const data = card.data as CommuteData;
  const stop = visibleStops(data)[0];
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
  name: 'TransTrack',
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
  boardButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  ride: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  strip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 8,
  },
  stripLine: {
    flex: 1,
    minWidth: 12,
    marginTop: 2,
  },
  stripNode: {
    alignItems: 'center',
    maxWidth: 72,
    gap: 3,
  },
  stripDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  stripLabel: {
    fontSize: 10,
  },
  rideText: {
    flex: 1,
    gap: 1,
  },
  rideTitle: {
    fontSize: 15,
  },
  rideSub: {
    fontSize: 12,
    opacity: 0.85,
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
  tabs: {
    gap: 6,
    paddingRight: 4,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    maxWidth: 200,
  },
  tabText: {
    fontSize: 13,
  },
  fresh: {
    fontSize: 10,
    marginBottom: -2,
  },
  stopHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stopTitle: {
    flexShrink: 1,
  },
  stopName: {
    fontSize: 15,
    flexShrink: 1,
  },
  stopStand: {
    fontSize: 11,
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
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
  },
  source: {
    opacity: 0.9,
  },
  status: {
    fontSize: 11,
  },
  struck: {
    textDecorationLine: 'line-through',
  },
  detail: {
    fontSize: 12,
  },
  grip: {
    width: 28,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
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
  section: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 54,
  },
  sectionTitles: {
    flexShrink: 1,
    gap: 2,
  },
  sectionTitle: {
    fontSize: 16,
  },
  sectionSummary: {
    fontSize: 12,
  },
  sectionBody: {
    paddingBottom: 6,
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
