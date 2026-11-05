import { BellRing, Route, X } from 'lucide-react-native';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { newId } from '@/utils/newId';
import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { currentFix, useLocationStore } from '@/location/locationStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow, useNowEvery } from '@/hooks/useNow';
import type { WidgetBodyProps } from '@/root/types';
import { usePollingStore } from '@/root/widgets/commute/pollingStore';
import { closestStopId } from '@/root/widgets/commute/nearest';
import { activeRide, alertTargetOf, endRide, journeyLegs, placeOfStop, rideBasis, rideHeadline, startJourney, startRide, targetLabel, type Ride } from '@/root/widgets/commute/ride';
import { activeGroupOf, alertsForStops, groupOf, isTracking, manualRefresh, busRealtimeOn, upcomingFor, useCommuteStore, visibleStops, type CommuteData, type CommuteStop, type AlertTarget, type Upcoming } from '@/root/widgets/commute/store';
import { Holdable, PageMenu } from '@/root/PageTabs';
import { stationLabel } from '@/root/widgets/commute/trains';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';
import { TEXT_TICK_MS, COLLAPSED_STOPS, COLLAPSED_ROWS, EXPANDED_ROWS, watchedStop, mapStopsOf, useCommuteRefresh } from '@/root/widgets/commute/ui/shared';
import { StopMap, MapCarousel } from '@/root/widgets/commute/ui/Maps';
import { AlertList, StopBlock } from '@/root/widgets/commute/ui/StopBlock';
import { styles } from '@/root/widgets/commute/ui/styles';

/**
 * Commute: your train stations and bus stops, with what's leaving next as
 * boxed figures. Trains are live from Transperth (delays, platform, cars);
 * buses come from the official timetable, marked ~. Expanded, a wireframe
 * map shows the trains coming in to the station you watch.
 */
export function CommuteBody({ card, expanded, fullscreen, header }: WidgetBodyProps) {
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
        if (result === true) haptics.success();
        else {
          haptics.error();
          Alert.alert('Can’t start the journey', result);
        }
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
        if (result === true) haptics.success();
        else {
          haptics.error();
          Alert.alert('Can’t set that alert', result);
        }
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
                haptics.grow();
                setMenu(index);
              }}
            >
              <Pressable
                onPress={() => {
                  // Tapping the group you're already on pulls out its menu.
                  if (on) {
                    haptics.grow();
                    setMenu(index);
                    return;
                  }
                  haptics.step();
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
          haptics.step();
          endRide(cardId);
        }}
      >
        <X size={18} color={colors.accentInk} />
      </Pressable>
    </Surface>
  );
}
