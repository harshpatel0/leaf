import {
  Ban,
  Car,
  Construction,
  LocateFixed,
  MapPin,
  Plus,
  Search,
  TrafficCone,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { newId } from '@/utils/newId';
import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { SETTLE_DELAY } from '@/root/settleDelay';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors, useIsLightTheme } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { Chip, ChipRow, ConnectionsRow, SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { BoxedTime } from '@/ui/BoxedTime';
import type { Incident, Spot } from '@/root/widgets/traffic/api';
import { boxAround, type LatLon, type Level, type Run } from '@/root/widgets/traffic/geo';
import {
  askForLocation,
  bestTime,
  CLEARED,
  checkLocationPermission,
  MAX_VIA,
  MAX_WAYS,
  NEARBY_RADIUS_M,
  needsLocation,
  origin,
  pickedWay,
  refreshTraffic,
  sourceOf,
  trafficKeys,
  useTrafficKeys,
  spotAt,
  trafficTitle,
  useTrafficStatus,
  wayLabel,
  waysOf,
  type Drive,
  type TrafficKeys,
  type MapMode,
  type TrafficData,
  type Way,
} from '@/root/widgets/traffic/model';
import { resolveSuggestion, suggestPlaces, type Suggestion } from '@/root/widgets/traffic/places';
import { changesAhead, spotNow, worstNow, type RoadWeather } from '@/root/widgets/traffic/roadWeather';
import { levelColor, MAP_CREDIT, TrafficMap, type MapMarker } from '@/root/widgets/traffic/TrafficMap';
import { describeWeather } from '@/root/widgets/weather/codes';
import { TempChart } from '@/root/widgets/weather/TempChart';
import { Surface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

const mins = (seconds: number) => Math.max(1, Math.round(seconds / 60));
const km = (meters: number) => (meters >= 10_000 ? `${Math.round(meters / 1000)} km` : `${(meters / 1000).toFixed(1)} km`);

/** Minutes lost to traffic, when it's worth mentioning. */
function delayOf(drive: { seconds: number; freeSeconds: number | null }): number {
  return drive.freeSeconds != null ? Math.max(0, Math.round((drive.seconds - drive.freeSeconds) / 60)) : 0;
}

function trafficWord(drive: Drive): string {
  if (drive.source === 'osm') return 'usual time, no live traffic';
  const delay = delayOf(drive);
  if (delay <= 1) return 'traffic’s clear';
  return `+${delay} min in traffic`;
}

/** Incident type → icon + words. */
function incidentKind(category: number): { Icon: LucideIcon; label: string } {
  if (category === 1) return { Icon: TriangleAlert, label: 'Crash' };
  if (category === 8) return { Icon: Ban, label: 'Road closed' };
  if (category === 7) return { Icon: TrafficCone, label: 'Lane closed' };
  if (category === 9) return { Icon: Construction, label: 'Roadworks' };
  if (category === 14) return { Icon: TriangleAlert, label: 'Broken-down vehicle' };
  if (category === 2 || category === 3 || category === 4 || category === 5 || category === 10 || category === 11) {
    return { Icon: TriangleAlert, label: 'Dangerous conditions' };
  }
  return { Icon: Car, label: 'Slow traffic' };
}

const magnitudeLevel = (m: number): Level => (m >= 3 ? 3 : m === 2 ? 2 : 1);

/** Keeps the card fresh while it's on screen: checked each minute (each part has its own pace). */
function useTrafficRefresh(cardId: string, data: TrafficData, active: boolean, keys: TrafficKeys) {
  const now = useNow();
  // So does a new route, or another way picked: not up to a minute of "Finding the way…".
  const { to, from, ways, pick, prefer, aheadHours } = data;
  // A key added or changed in Connections refreshes straight away.
  const keyed = `${keys.tomtom ?? ''}|${keys.google ?? ''}`;
  useEffect(() => {
    if (!active) return;
    // A beat after landing, so the cards' first fetches don't all fire in the settle frame.
    const first = setTimeout(() => void refreshTraffic(cardId), SETTLE_DELAY.traffic);
    return () => clearTimeout(first);
  }, [active, cardId, now, keyed, to, from, ways, pick, prefer, aheadHours]);
}

/**
 * Traffic: with a destination, how long the drive takes now (each of your
 * ways there), how that changes if you leave later, the best time to go, and
 * the weather along the road. Without one, what's slowing traffic near you.
 * A map of it sits behind the card or on top.
 */
function TrafficBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as TrafficData;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const compact = useUiStore((state) => state.compactCards);
  const isLight = useIsLightTheme();
  const appActive = useAppActive();
  const active = appActive && (onRoot || fullscreen);
  const error = useTrafficStatus((s) => s.error[card.id] ?? null);
  const busy = useTrafficStatus((s) => s.busy[card.id] ?? false);
  const permission = useTrafficStatus((s) => s.location);
  const keys = useTrafficKeys();
  useTrafficRefresh(card.id, data, active, keys);
  useEffect(() => {
    if (needsLocation(data) && permission === null) void checkLocationPermission();
  }, [data, permission]);

  const open = expanded || fullscreen;
  const mode: MapMode = data.mapMode ?? 'background';
  const routeMode = !!data.to;

  // Nearby traffic (or a drive from here) needs your location first.
  if (needsLocation(data) && !data.here) {
    return (
      <View style={styles.gap}>
        {header}
        {permission === 'granted' || permission === null ? (
          error ? (
            <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text>
          ) : (
            <ActivityIndicator color={colors.textFaint} style={styles.loading} />
          )
        ) : (
          <>
            <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>
              {routeMode
                ? 'Your drive starts where you are - Leaf needs your location for that. Or set a start in this card’s settings.'
                : 'Traffic near you needs your location. Or set a route in this card’s settings.'}
            </Text>
            <SmallButton selected onPress={() => void askForLocation(card.id)}>
              <View style={styles.buttonRow}>
                <LocateFixed size={15} color={colors.accentInk} />
                <Text style={[styles.buttonLabel, { color: colors.accentInk, fontFamily: fonts.medium }]}>Use my location</Text>
              </View>
            </SmallButton>
          </>
        )}
      </View>
    );
  }

  const drives = data.drives ?? [];
  const way = pickedWay(data);
  const drive = drives.find((d) => d.wayId === way.id) ?? null;
  const best = data.outlook && data.outlook.wayId === way.id ? bestTime(data.outlook, now) : null;
  const weather = data.weather ?? null;

  // --- the map ---
  const here = data.here?.at ?? null;
  const markers: MapMarker[] = [];
  let runs: Run[] = [];
  let ghosts: LatLon[][] = [];
  let fit: LatLon[] = [];
  if (routeMode) {
    const start = origin(data);
    if (start) markers.push({ at: start, kind: data.from ? 'from' : 'here' });
    markers.push({ at: spotAt(data.to!), kind: 'to' });
    // The way being followed in traffic colours; your other ways faint underneath.
    runs = drive?.runs ?? [];
    ghosts = drives.filter((d) => d.wayId !== way.id).flatMap((d) => d.runs.map((r) => r.pts));
    fit = [...markers.map((m) => m.at), ...drives.flatMap((d) => d.runs.flatMap((r) => r.pts))];
  } else if (here) {
    markers.push({ at: here, kind: 'here' });
    const [s, w, n, e] = boxAround(here, NEARBY_RADIUS_M * 0.6);
    fit = [
      [s, w],
      [n, e],
    ];
    runs = (data.incidents?.list ?? []).filter((i) => i.line.length > 1).map((i) => ({ level: magnitudeLevel(i.magnitude), pts: i.line }));
  }
  const showMap = open && active && mode !== 'off' && fit.length > 0;
  const source = sourceOf(data, keys);
  // TomTom's traffic layer whenever there's a key for it (it's free), unless the drive is on Google.
  const flowKey = source === 'tomtom' || !routeMode ? keys.tomtom : null;
  const dimTiles = isLight ? 0.5 : 0.4;
  const pad = compact ? styles.bleedCompact : styles.bleed;
  const map = showMap ? (
    mode === 'background' ? (
      <TrafficMap
        fit={fit}
        runs={runs}
        ghosts={ghosts}
        markers={markers}
        flowKey={flowKey}
        tileOpacity={dimTiles}
        lineOpacity={0.85}
        style={fullscreen ? styles.bleedFull : pad}
      />
    ) : (
      <Surface material="inset" radius={14} style={[styles.mapTop, { height: fullscreen ? 340 : 200 }]}>
        <TrafficMap fit={fit} runs={runs} ghosts={ghosts} markers={markers} flowKey={flowKey} style={StyleSheet.absoluteFill} />
      </Surface>
    )
  ) : null;

  const credit = showMap ? (
    <Text style={[styles.credit, { color: colors.textFaint, fontFamily: fonts.regular }]}>
      {[MAP_CREDIT, flowKey || source === 'tomtom' ? 'Traffic © TomTom' : source === 'google' ? 'Traffic: Google Maps' : null, 'Weather: Open-Meteo']
        .filter(Boolean)
        .join(GAP)}
    </Text>
  ) : null;

  const errorLine = error ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null;

  // ------------------------------------------------------------ near you
  if (!routeMode) {
    const incidents = [...(data.incidents?.list ?? [])].sort((a, b) => b.delaySeconds - a.delaySeconds || b.magnitude - a.magnitude);
    const jams = incidents.filter((i) => i.magnitude > 0 || i.delaySeconds > 0);
    const worst = jams[0];
    const headline = !keys.tomtom
      ? 'Add a free TomTom key for traffic'
      : !data.incidents
        ? 'Checking the roads…'
        : jams.length === 0
          ? 'Roads are clear near you'
          : `${jams.length} ${jams.length === 1 ? 'hold-up' : 'hold-ups'} near you`;
    const sub = worst
      ? `Worst: ${incidentKind(worst.category).label.toLowerCase()} on ${worst.road || worst.from || 'a road nearby'}${worst.delaySeconds > 60 ? `${GAP}+${mins(worst.delaySeconds)} min` : ''}`
      : weatherLine(weather, now);

    return (
      <View style={[styles.gap, fullscreen && showMap && mode === 'background' && styles.fullRoom]}>
        {mode === 'background' ? map : null}
        <View style={styles.top}>
          <View style={styles.topText}>
            {header}
            <Text style={[styles.headline, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
              {headline}
            </Text>
            {sub ? (
              <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={open ? 2 : 1}>
                {sub}
              </Text>
            ) : null}
          </View>
          {busy && !data.incidents && !!keys.tomtom ? <ActivityIndicator color={colors.textFaint} /> : <WeatherBadge weather={weather} />}
        </View>
        {!open ? null : (
          <>
            {errorLine}
            {mode === 'top' ? map : null}
            {jams.length > 0 ? (
              <View style={styles.section}>
                <Caption>{'WHAT’S SLOWING THINGS DOWN'}</Caption>
                {jams.slice(0, fullscreen ? 12 : 5).map((inc) => (
                  <IncidentRow key={inc.id} incident={inc} />
                ))}
              </View>
            ) : null}
            <RoadWeatherSection weather={weather} now={now} title="WEATHER ON THE ROADS" />
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              Set a route in this card’s settings for travel times, a traffic graph and the best time to leave.
            </Text>
            {credit}
          </>
        )}
      </View>
    );
  }

  // ------------------------------------------------------------ a route
  const outlook = data.outlook && data.outlook.wayId === way.id ? data.outlook : null;
  const summary = drive
    ? [wayLabel(way, drive), weatherLine(weather, now)].filter(Boolean).join(GAP)
    : error
      ? null
      : 'Finding the way…';

  return (
    <View style={[styles.gap, fullscreen && showMap && mode === 'background' && styles.fullRoom]}>
      {mode === 'background' ? map : null}
      <View style={styles.top}>
        <View style={styles.topText}>
          {header}
          {drive ? (
            <Text style={[styles.headline, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
              <Text style={{ color: colors.accentText, fontFamily: fonts.bold }}>{`${mins(drive.seconds)} min`}</Text>
              {`  ${trafficWord(drive)}`}
            </Text>
          ) : null}
          {summary ? (
            <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={open ? 2 : 1}>
              {summary}
            </Text>
          ) : null}
        </View>
        {best ? (
          <View style={styles.best}>
            <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]}>BEST TO LEAVE</Text>
            <BoxedTime at={best.at} now={now} />
          </View>
        ) : busy && !drive ? (
          <ActivityIndicator color={colors.textFaint} />
        ) : null}
      </View>
      {!open ? (
        errorLine
      ) : (
        <>
          {errorLine}
          {mode === 'top' ? map : null}
          {drives.length > 1 ? <WaysList data={data} drives={drives} picked={way.id} onPick={(id) => update({ pick: id })} /> : null}
          {drive && drives.length <= 1 ? (
            <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              {`${km(drive.meters)}${GAP}arrive about ${formatClock(now + drive.seconds * 1000)}`}
            </Text>
          ) : null}
          {drive && drive.jams.length > 0 ? <JamsList drive={drive} /> : null}
          {outlook && outlook.points.length > 1 ? (
            <OutlookChart outlook={outlook} bestIndex={best?.index ?? 0} height={fullscreen ? 240 : 150} saves={best?.saves ?? 0} />
          ) : drive?.source === 'osm' ? (
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              No live traffic without a key - add a free TomTom key (or a Google Maps key) in this card’s settings for traffic, the graph and the best time to leave.
            </Text>
          ) : null}
          <RoadWeatherSection weather={weather} now={now} title="WEATHER ON THE WAY" />
          {credit}
        </>
      )}
    </View>
  );
}

/** "Rain near Midland" / "Rain from 17:00 at Perth Airport" - the weather that matters for the drive. */
function weatherLine(weather: RoadWeather | null, now: number): string | null {
  if (!weather) return null;
  const worst = worstNow(weather);
  if (worst && worst.condition.severity > 0) return `${worst.condition.label} near ${worst.spot.label}`;
  const change = changesAhead(weather, now).find((c) => !c.clearing);
  if (change) return `${change.condition.label} from ${formatClock(change.time)}`;
  return 'Dry roads';
}

function Caption({ children }: { children: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return <Text style={[styles.caption, { color: colors.textFaint, fontFamily: fonts.bold }]}>{children}</Text>;
}

/** The weather where you are, small, top-right (near-you mode). */
function WeatherBadge({ weather }: { weather: RoadWeather | null }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const spot = weather?.spots[0];
  if (!spot) return null;
  const { Icon } = describeWeather(spot.now.code, spot.now.isDay);
  return (
    <View style={styles.badge}>
      <Text style={[styles.badgeTemp, { color: colors.accentText, fontFamily: fonts.bold }]}>{`${Math.round(spot.now.temp)}°`}</Text>
      <Icon size={26} color={colors.accent} strokeWidth={1.8} />
    </View>
  );
}

/** Each of your ways there, with its time now - tap one to follow it (graph, best time, map). */
function WaysList({ data, drives, picked, onPick }: { data: TrafficData; drives: Drive[]; picked: string; onPick: (id: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const quickest = Math.min(...drives.map((d) => d.seconds));
  return (
    <View style={styles.section}>
      <Caption>YOUR WAYS THERE</Caption>
      {waysOf(data).map((way) => {
        const drive = drives.find((d) => d.wayId === way.id);
        const on = way.id === picked;
        return (
          <Pressable
            key={way.id}
            onPress={() => {
              haptics.step();
              onPick(way.id);
            }}
            style={({ pressed }) => [styles.wayRow, pressed && { backgroundColor: colors.tilePressed }]}
          >
            <View style={[styles.wayDot, { borderColor: on ? colors.accent : colors.textFaint, backgroundColor: on ? colors.accent : 'transparent' }]} />
            <View style={styles.rowText}>
              <Text style={[styles.wayName, { color: colors.text, fontFamily: on ? fonts.bold : fonts.medium }]} numberOfLines={1}>
                {wayLabel(way, drive)}
              </Text>
              {drive ? (
                <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
                  {`${km(drive.meters)}${GAP}${trafficWord(drive)}`}
                </Text>
              ) : null}
            </View>
            {drive ? (
              <Text style={[styles.wayTime, { color: drive.seconds === quickest ? colors.accentText : colors.text, fontFamily: fonts.bold }]}>
                {`${mins(drive.seconds)} min`}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function JamsList({ drive }: { drive: Drive }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const words = { jam: 'Queue', roadworks: 'Roadworks', closed: 'Road closed', other: 'Hold-up' } as const;
  return (
    <View style={styles.section}>
      <Caption>ON YOUR WAY</Caption>
      {drive.jams.slice(0, 4).map((jam, i) => (
        <View key={i} style={styles.jamRow}>
          <View style={[styles.levelBar, { backgroundColor: levelColor(jam.kind === 'closed' ? 3 : jam.delaySeconds > 300 ? 3 : jam.delaySeconds > 90 ? 2 : 1, colors.accent) }]} />
          <Text style={[styles.jamText, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
            {words[jam.kind]}
            <Text style={{ color: colors.textMuted }}>{jam.speedKmh != null && jam.kind === 'jam' ? `, moving at ${jam.speedKmh} km/h` : ''}</Text>
          </Text>
          {jam.delaySeconds >= 60 ? <DelayPill seconds={jam.delaySeconds} /> : null}
        </View>
      ))}
    </View>
  );
}

function DelayPill({ seconds }: { seconds: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Surface material="inset" radius={6} style={styles.pill}>
      <Text style={[styles.pillText, { color: colors.text, fontFamily: fonts.heavy }]}>{`+${mins(seconds)} min`}</Text>
    </Surface>
  );
}

function IncidentRow({ incident }: { incident: Incident }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { Icon, label } = incidentKind(incident.category);
  const where = incident.road || incident.from;
  const span = incident.from && incident.to ? `${incident.from} → ${incident.to}` : incident.description;
  return (
    <View style={styles.jamRow}>
      <Icon size={16} color={levelColor(magnitudeLevel(incident.magnitude), colors.accent)} />
      <View style={styles.rowText}>
        <Text style={[styles.jamText, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {where ? `${label}${GAP}${where}` : label}
        </Text>
        {span ? (
          <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
            {`${span}${incident.lengthM > 200 ? `${GAP}${km(incident.lengthM)}` : ''}`}
          </Text>
        ) : null}
      </View>
      {incident.delaySeconds >= 60 ? <DelayPill seconds={incident.delaySeconds} /> : null}
    </View>
  );
}

/** Travel time by when you leave, scrubbable - starts on the best time. */
function OutlookChart({ outlook, bestIndex, height, saves }: { outlook: NonNullable<TrafficData['outlook']>; bestIndex: number; height: number; saves: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const points = outlook.points;
  const values = points.map((p) => p.seconds / 60);
  const hourly = points.flatMap((p, i) => (i > 0 && new Date(p.at).getMinutes() === 0 ? [{ index: i, text: formatClock(p.at) }] : []));
  return (
    <View style={styles.section}>
      <Caption>{saves >= 120 ? `IF YOU LEAVE AT… WAIT AND SAVE ${mins(saves)} MIN` : 'IF YOU LEAVE AT…'}</Caption>
      <TempChart
        key={`${outlook.fetchedAt}`}
        height={height}
        values={values}
        initialIndex={bestIndex}
        axisLabels={[{ index: 0, text: 'Now' }, ...hourly]}
        describe={(i) => {
          const p = points[i];
          const delay = delayOf(p);
          return [
            `${i === 0 ? 'Leave now' : `Leave ${formatClock(p.at)}`}${GAP}${mins(p.seconds)} min${i === bestIndex ? ' (best)' : ''}`,
            `${delay > 1 ? `+${delay} min in traffic` : 'little traffic'}${GAP}arrive ${formatClock(Math.max(p.at, outlook.fetchedAt) + p.seconds * 1000)}`,
          ];
        }}
      />
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Higher means a longer drive. Later times are predicted from typical traffic.
      </Text>
    </View>
  );
}

/** Conditions at each place along the way now, then what's changing. */
function RoadWeatherSection({ weather, now, title }: { weather: RoadWeather | null; now: number; title: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  if (!weather) return null;
  const changes = changesAhead(weather, now);
  return (
    <View style={styles.section}>
      <Caption>{title}</Caption>
      {weather.spots.map((spot, i) => {
        const condition = spotNow(spot);
        const { Icon, label } = describeWeather(spot.now.code, spot.now.isDay);
        const ink = condition.severity >= 2 ? colors.danger : condition.severity === 1 ? colors.accent : colors.textMuted;
        return (
          <View key={i} style={styles.weatherRow}>
            <Icon size={16} color={ink} />
            <Text style={[styles.weatherPlace, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
              {spot.label}
            </Text>
            <Text style={[styles.detail, { color: ink, fontFamily: fonts.medium }]} numberOfLines={1}>
              {`${condition.severity > 0 ? condition.label : label}${GAP}${Math.round(spot.now.temp)}°`}
            </Text>
          </View>
        );
      })}
      {changes.slice(0, 3).map((change, i) => (
        <Text key={i} style={[styles.detail, { color: change.clearing ? colors.textMuted : colors.accentText, fontFamily: fonts.medium }]}>
          {change.clearing
            ? `${change.condition.label} clearing by ${formatClock(change.time)} near ${change.label}`
            : `${change.condition.label} from ${formatClock(change.time)} near ${change.label}`}
        </Text>
      ))}
    </View>
  );
}

// ------------------------------------------------------------------ settings

function TrafficSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as TrafficData;
  const colors = useColors();
  const fonts = useFontFamily();
  const [picking, setPicking] = useState<null | 'from' | 'to' | { way: string }>(null);
  const ways = waysOf(data);
  const setWays = (next: Way[]) => update({ ways: next, pick: next.some((w) => w.id === data.pick) ? data.pick : null, ...CLEARED });
  const near = data.here?.at ?? (data.from ? spotAt(data.from) : null);
  const mode = data.mapMode ?? 'background';
  const keys = useTrafficKeys();

  const onPick = (spot: Spot) => {
    haptics.step();
    if (picking === 'from') update({ from: spot, ...CLEARED });
    else if (picking === 'to') update({ to: spot, ...CLEARED });
    else if (picking) setWays(ways.map((w) => (w.id === picking.way ? { ...w, via: [...w.via, spot] } : w)));
    setPicking(null);
  };
  const picker = (
    <PlaceSearch
      near={near}
      googleKey={keys.google}
      placeholder={picking === 'from' ? 'Start from…' : picking === 'to' ? 'Where to?' : 'Go by… (a road, suburb or place)'}
      onPick={onPick}
      onCancel={() => setPicking(null)}
    />
  );

  return (
    <>
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        With a destination this card follows your drive. Without one it shows traffic near you.
      </Text>
      <SettingRow label={`From: ${data.from?.name ?? 'Where you are'}`}>
        <SmallButton selected={!data.from} onPress={() => update({ from: null, ...CLEARED })}>
          <LocateFixed size={16} color={!data.from ? colors.accentInk : colors.text} />
        </SmallButton>
        <SmallButton selected={picking === 'from'} onPress={() => setPicking(picking === 'from' ? null : 'from')}>
          <Search size={16} color={picking === 'from' ? colors.accentInk : colors.text} />
        </SmallButton>
      </SettingRow>
      {picking === 'from' ? picker : null}
      <SettingRow label={`To: ${data.to?.name ?? 'Nowhere (traffic near you)'}`}>
        {data.to ? (
          <SmallButton onPress={() => update({ to: null, ways: undefined, pick: null, ...CLEARED })}>
            <X size={16} color={colors.text} />
          </SmallButton>
        ) : null}
        <SmallButton selected={picking === 'to'} onPress={() => setPicking(picking === 'to' ? null : 'to')}>
          <Search size={16} color={picking === 'to' ? colors.accentInk : colors.text} />
        </SmallButton>
      </SettingRow>
      {picking === 'to' ? picker : null}

      {data.to ? (
        <>
          {ways.map((way, i) => (
            <View key={way.id}>
              <SettingRow label={ways.length > 1 ? `Way ${i + 1}` : 'Your way'}>
                {way.via.length < MAX_VIA ? (
                  <SmallButton
                    selected={typeof picking === 'object' && picking?.way === way.id}
                    onPress={() => setPicking(typeof picking === 'object' && picking?.way === way.id ? null : { way: way.id })}
                  >
                    <View style={styles.buttonRow}>
                      <Plus size={14} color={colors.text} />
                      <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Via</Text>
                    </View>
                  </SmallButton>
                ) : null}
                {ways.length > 1 ? (
                  <SmallButton onPress={() => setWays(ways.filter((w) => w.id !== way.id))}>
                    <X size={16} color={colors.text} />
                  </SmallButton>
                ) : null}
              </SettingRow>
              <View style={styles.viaList}>
                {way.via.length === 0 ? (
                  <Text style={[styles.detail, { color: colors.textFaint, fontFamily: fonts.regular }]}>The fastest way at the time</Text>
                ) : (
                  way.via.map((v, j) => (
                    <SmallButton key={j} onPress={() => setWays(ways.map((w) => (w.id === way.id ? { ...w, via: w.via.filter((_, k) => k !== j) } : w)))}>
                      <View style={styles.buttonRow}>
                        <MapPin size={13} color={colors.textMuted} />
                        <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>{v.name}</Text>
                        <X size={12} color={colors.textMuted} />
                      </View>
                    </SmallButton>
                  ))
                )}
              </View>
              {typeof picking === 'object' && picking?.way === way.id ? picker : null}
            </View>
          ))}
          {ways.length < MAX_WAYS ? (
            <SettingRow label="Another way there">
              <SmallButton
                onPress={() => {
                  const id = newId();
                  setWays([...ways, { id, via: [] }]);
                  setPicking({ way: id });
                }}
              >
                <Plus size={16} color={colors.text} />
              </SmallButton>
            </SettingRow>
          ) : null}
          <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            Add a way through the roads or suburbs you take, and the card compares them live.
          </Text>
          <ChipRow label="Look ahead">
            {[2, 3, 4].map((h) => (
              <Chip key={h} label={`${h} hours`} selected={(data.aheadHours ?? 3) === h} onPress={() => update({ aheadHours: h, outlook: null })} />
            ))}
          </ChipRow>
        </>
      ) : null}

      <ChipRow label="Map">
        {(
          [
            ['background', 'Behind the card'],
            ['top', 'On top'],
            ['off', 'Off'],
          ] as const
        ).map(([key, label]) => (
          <Chip key={key} label={label} selected={mode === key} onPress={() => update({ mapMode: key })} />
        ))}
      </ChipRow>

      {keys.tomtom && keys.google ? (
        <ChipRow label="Traffic from">
          <Chip label="TomTom" selected={sourceOf(data, keys) === 'tomtom'} onPress={() => update({ prefer: 'tomtom', ...CLEARED })} />
          <Chip label="Google Maps" selected={sourceOf(data, keys) === 'google'} onPress={() => update({ prefer: 'google', ...CLEARED })} />
        </ChipRow>
      ) : null}
      <ConnectionsRow services={['tomtom', 'google-maps']} />
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        Live traffic comes from TomTom (free), or Google Maps. Without either you get the route and its usual time, but no live traffic.
      </Text>
      <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        {`${MAP_CREDIT}. Places by Photon (komoot). Routes without a key by OSRM. Weather by Open-Meteo.`}
      </Text>
    </>
  );
}

/** Places as you type, named the way Google Maps names them. */
function PlaceSearch({
  near,
  googleKey,
  placeholder,
  onPick,
  onCancel,
}: {
  near: LatLon | null;
  googleKey: string | null;
  placeholder: string;
  onPick: (spot: Spot) => void;
  onCancel: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Suggestion[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One Google autocomplete session per search: typing + the pick are billed as one.
  const [session] = useState(() => `${newId()}${newId()}`);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      setBusy(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setBusy(true);
      suggestPlaces(query, near, googleKey, session)
        .then((found) => {
          if (cancelled) return;
          setResults(found);
          setError(null);
        })
        .catch((e: Error) => !cancelled && setError(e.message))
        .finally(() => !cancelled && setBusy(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, near, googleKey, session]);

  const pick = (s: Suggestion) => {
    resolveSuggestion(s, googleKey, session)
      .then(onPick)
      .catch((e: Error) => setError(e.message));
  };

  return (
    <View style={styles.picker}>
      <Surface material="inset" radius={17} style={styles.search}>
        <Search size={15} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          autoCorrect={false}
          autoFocus
          style={[styles.searchInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
        {busy ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
        <Pressable onPress={onCancel} hitSlop={8}>
          <X size={15} color={colors.textMuted} />
        </Pressable>
      </Surface>
      {error ? <Text style={[styles.detail, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}
      {results.map((s) => (
        <Pressable
          key={s.id}
          onPress={() => pick(s)}
          style={({ pressed }) => [styles.result, { borderTopColor: colors.border }, pressed && { backgroundColor: colors.tilePressed }]}
        >
          <MapPin size={15} color={colors.textMuted} />
          <View style={styles.rowText}>
            <Text style={[styles.resultName, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
              {s.name}
            </Text>
            {s.detail ? (
              <Text style={[styles.detail, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
                {s.detail}
              </Text>
            ) : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

// ------------------------------------------------------------------ pinned / summary

/** Pinned to Tiles: the drive now and the best time to leave (or what's near you). */
function TrafficPinned({ card }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const data = card.data as TrafficData;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const slim = useUiStore((s) => s.slimPinned);
  const onTiles = useUiStore((s) => s.settledPage === PageId.Tiles);
  const appActive = useAppActive();
  useTrafficRefresh(card.id, data, appActive && onTiles, useTrafficKeys());
  const way = pickedWay(data);
  const best = data.outlook && data.outlook.wayId === way.id ? bestTime(data.outlook, now) : null;
  const text = trafficSummary(card);
  const [head, ...rest] = text.split(GAP);

  return (
    <Surface radius={slim ? 14 : 18} style={[styles.pinned, slim && styles.pinnedSlim]}>
      <Pressable
        style={styles.pinnedMain}
        onPress={() => {
          useRootStore.getState().setFocusCard(card.id);
          useUiStore.getState().setCurrentPage(PageId.Root);
        }}
      >
        <Car size={slim ? 14 : 16} color={colors.accent} />
        {slim ? (
          <Text style={[styles.pinnedText, styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
            <Text style={{ color: colors.text, fontFamily: fonts.bold }}>{`${trafficTitle(card)}  `}</Text>
            {text}
          </Text>
        ) : (
          <View style={styles.pinnedText}>
            <Text style={[styles.pinnedName, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
              {trafficTitle(card)}
            </Text>
            <Text style={[styles.detail, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
              <Text style={{ color: colors.accentText }}>{head}</Text>
              {rest.length ? `${GAP}${rest.join(GAP)}` : ''}
            </Text>
          </View>
        )}
        {best ? <BoxedTime at={best.at} now={now} size="small" /> : null}
      </Pressable>
    </Surface>
  );
}

/** One line: the drive now, when to leave, the weather - or what's near you. Also the command line's preview. */
export function trafficSummary(card: RootCard): string {
  const data = card.data as TrafficData;
  const now = Date.now();
  if (!data.to) {
    if (!trafficKeys().tomtom) return 'Add a TomTom key (Settings → Connections) for traffic near you';
    const jams = (data.incidents?.list ?? []).filter((i) => i.magnitude > 0 || i.delaySeconds > 0);
    const line = weatherLine(data.weather ?? null, now);
    // Nothing has come back yet: not the same as nothing slowing things down.
    if (!data.incidents) return ['Checking the roads…', line].filter(Boolean).join(GAP);
    return [jams.length ? `${jams.length} ${jams.length === 1 ? 'hold-up' : 'hold-ups'} near you` : 'Roads clear near you', line].filter(Boolean).join(GAP);
  }
  const way = pickedWay(data);
  const drive = data.drives?.find((d) => d.wayId === way.id);
  if (!drive) return `To ${data.to.name}`;
  const best = data.outlook && data.outlook.wayId === way.id ? bestTime(data.outlook, now) : null;
  const leave = best ? (best.index === 0 || best.at - now < 60_000 ? 'leave now' : `best to leave ${formatClock(best.at)}`) : null;
  return [`${mins(drive.seconds)} min`, drive.source === 'osm' ? null : trafficWord(drive), leave, weatherLine(data.weather ?? null, now)].filter(Boolean).join(GAP);
}

export const trafficWidget: WidgetDefinition = {
  polls: true,
  type: 'traffic',
  name: 'Traffic',
  Icon: Car,
  title: trafficTitle,
  Body: TrafficBody,
  Settings: TrafficSettings,
  Pinned: TrafficPinned,
  summary: trafficSummary,
};

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  loading: {
    alignSelf: 'flex-start',
  },
  // The map fills the whole card behind everything (the card's padding is 20 / 18, compact 16 / 12).
  bleed: {
    position: 'absolute',
    left: -20,
    right: -20,
    top: -18,
    bottom: -18,
  },
  bleedCompact: {
    position: 'absolute',
    left: -16,
    right: -16,
    top: -12,
    bottom: -12,
  },
  bleedFull: {
    position: 'absolute',
    left: -20,
    right: -20,
    top: -8,
    bottom: -32,
  },
  fullRoom: {
    minHeight: 520,
  },
  mapTop: {
    overflow: 'hidden',
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  topText: {
    flex: 1,
    gap: 6,
  },
  headline: {
    fontSize: 16,
  },
  sub: {
    fontSize: 13,
  },
  best: {
    alignItems: 'flex-end',
    gap: 5,
  },
  caption: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  section: {
    gap: 6,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
  },
  detail: {
    fontSize: 12,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    paddingVertical: 4,
  },
  credit: {
    fontSize: 9,
    textAlign: 'right',
    marginTop: -6,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badgeTemp: {
    fontSize: 28,
    letterSpacing: -1,
  },
  wayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 40,
    borderRadius: 10,
  },
  wayDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  wayName: {
    fontSize: 14,
  },
  wayTime: {
    fontSize: 15,
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  jamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 30,
  },
  levelBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
  },
  jamText: {
    flex: 1,
    fontSize: 13,
  },
  pill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  pillText: {
    fontSize: 12,
  },
  weatherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  weatherPlace: {
    flex: 1,
    fontSize: 13,
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  buttonLabel: {
    fontSize: 13,
  },
  viaList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingBottom: 10,
  },
  picker: {
    gap: 4,
    paddingBottom: 6,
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
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  resultName: {
    fontSize: 14,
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
  pinnedText: {
    flex: 1,
  },
  pinnedName: {
    fontSize: 14,
  },
});
