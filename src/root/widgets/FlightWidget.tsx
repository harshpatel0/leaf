import { Plane, PlaneTakeoff, Search } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';

import { PageId } from '@/consts/pages';
import type { RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useAppActive } from '@/hooks/useAppActive';
import { useColors, useIsLightTheme } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import {
  fetchAircraft,
  fetchRoute,
  flightProgress,
  isAirborne,
  parseQuery,
  RateLimitedError,
  type Aircraft,
} from '@/root/widgets/flight/api';
import {
  CHECKIN_EVERY_OPTIONS,
  DEFAULT_CHECKIN_EVERY_MIN,
  DEFAULT_TRACK_EVERY_SEC,
  isWaiting,
  markDeparted,
  TRACK_EVERY_OPTIONS,
  type FlightData,
} from '@/root/widgets/flight/checkin';
import { FlightMap, MAP_ATTRIBUTION } from '@/root/widgets/flight/FlightMap';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { PlaneGlyph } from '@/ui/PlaneGlyph';
import { ProgressFill, useSmoothFraction } from '@/ui/ProgressFill';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

/** Collapsed or off screen: a light check each minute keeps the card and its pin current. */
const SLOW_MS = 60_000;
/** Only say tracking is unreachable after this many missed looks in a row (and never under 90 s). */
const ERROR_AFTER_MISSES = 3;
/** Fast fixes stay in memory; the card's saved copy is refreshed at most this often. */
const SAVE_MS = 60_000;

type Mode = NonNullable<FlightData['mode']>;

function formatLeft(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/** A fresh start for a new flight number / mode. */
export function resetFor(query: string, mode: Mode): Record<string, unknown> {
  return { query, mode, departedAt: null, routeTried: false, aircraft: undefined, route: undefined, checkedAt: undefined };
}

/**
 * Polls the plane's position while enabled: every `fastMs` (the card's
 * setting, 15 s by default) when open on screen, else every minute. Stretches
 * the gap when the service asks us to slow down. Fast fixes are kept in
 * memory (no storage write on every look); the
 * card's saved copy - which the pin and summary read - is refreshed each
 * minute, or at once when the flight appears, disappears or changes.
 */
function useFlightPolling(card: RootCard, update: (patch: Record<string, unknown>) => void, enabled: boolean, fastMs: number | null) {
  const data = card.data as FlightData;
  const [live, setLive] = useState<{ query: string; aircraft: Aircraft | null; at: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cardRef = useRef(card);
  const updateRef = useRef(update);
  useEffect(() => {
    cardRef.current = card;
    updateRef.current = update;
  });

  useEffect(() => {
    const raw = data.query;
    const query = raw ? parseQuery(raw) : null;
    if (!enabled || !raw || !query) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const base = fastMs ?? SLOW_MS;
    const errorAfter = Math.max(90_000, base * ERROR_AFTER_MISSES);
    let delay = base;
    let lastOk = Date.now();
    /** No answer yet since this flight was typed / the card woke: keep trying every few seconds. */
    let answered = false;
    let quickTries = 0;

    // A timeout chain, not an interval: each look waits for the last, and the
    // gap stretches when the service asks us to slow down.
    const schedule = (ms: number) => {
      if (!cancelled) timer = setTimeout(() => void tick(), ms);
    };

    const tick = async () => {
      try {
        const saved = cardRef.current.data as FlightData;
        const aircraft = await fetchAircraft(query);
        if (cancelled) return;
        const at = Date.now();
        lastOk = at;
        answered = true;
        delay = Math.max(base, Math.round(delay / 2));
        setLive({ query: raw, aircraft, at });
        setError(null);
        const newCallsign = !!aircraft?.callsign && aircraft.callsign !== saved.aircraft?.callsign;
        const appeared = (aircraft === null) !== (saved.aircraft === null) || saved.aircraft === undefined;
        const stale = !saved.checkedAt || at - saved.checkedAt >= SAVE_MS;
        // A flight with no known route is asked about again with the minute's save, not on every fast look.
        const needRoute = !!aircraft?.callsign && (newCallsign || (!saved.route && stale));
        if (needRoute || appeared || stale) {
          const route = needRoute ? await fetchRoute(aircraft!.callsign as string).catch(() => null) : saved.route ?? null;
          if (cancelled) return;
          // Checked in and spotted airborne from here first: hand over to tracking.
          if (isWaiting(saved) && isAirborne(aircraft)) markDeparted(cardRef.current, aircraft as Aircraft, route);
          else updateRef.current({ aircraft, route, checkedAt: at });
        }
      } catch (e) {
        if (cancelled) return;
        // Slowed down (or a blip): back off quietly; keep showing the last fix.
        if (e instanceof RateLimitedError) delay = Math.min(base * 4, delay * 2);
        if (Date.now() - lastOk > errorAfter) setError('Couldn’t reach flight tracking');
        // Nothing to show yet: don't make them wait a whole poll for the first fix.
        if (!answered && quickTries < 6) {
          quickTries += 1;
          schedule(3000 * quickTries);
          return;
        }
      }
      schedule(delay);
    };

    const saved = cardRef.current.data as FlightData;
    const due = !saved.checkedAt || Date.now() - saved.checkedAt >= base;
    if (due) void tick();
    else schedule(base);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [data.query, enabled, fastMs]);

  const fresh = live && live.query === data.query && (!data.checkedAt || live.at >= data.checkedAt);
  return {
    aircraft: fresh ? live.aircraft : data.aircraft,
    fixAt: fresh ? live.at : data.checkedAt,
    error,
  };
}

function formatAgoShort(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m ago`;
}

/**
 * Flight tracker: type a flight number (QF72) or a plane (VH-EBK, or its hex
 * code). Shows where it is on its route, how long it has left and when it
 * lands. Or check in to a flight before it leaves: the card waits at the
 * gate and switches to tracking the moment it takes off.
 *
 * Expanded and on screen, it follows the plane every 15 s (adjustable) over a faint terrain
 * map; otherwise it checks once a minute and draws no map at all.
 */
function FlightBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as FlightData;
  const colors = useColors();
  const fonts = useFontFamily();
  const onRoot = useUiStore((state) => state.settledPage === PageId.Root);
  const isLight = useIsLightTheme();
  const appActive = useAppActive();
  const open = expanded || fullscreen;
  const onScreen = appActive && (onRoot || fullscreen);
  const waiting = isWaiting(data);
  // Waiting flights are watched app-wide at the check-in pace (startFlightCheckinSync).
  const trackMs = (data.trackEverySec ?? DEFAULT_TRACK_EVERY_SEC) * 1000;
  const { aircraft, fixAt, error } = useFlightPolling(card, update, appActive && !waiting, open && onScreen ? trackMs : null);

  if (!data.query) {
    return (
      <View style={styles.gap}>
        {header}
        <FlightInput onSubmit={(query, mode) => update(resetFor(query, mode))} />
      </View>
    );
  }

  if (waiting) {
    return <CheckinBody data={data} aircraft={aircraft} header={header} open={open} />;
  }

  const route = data.route;
  const progress = aircraft && route ? flightProgress(aircraft, route) : null;
  const lands = progress?.remainingMs != null && fixAt ? fixAt + progress.remainingMs : null;
  const loading = aircraft === undefined;
  const showMap = data.showMap !== false && open && onScreen && !!aircraft;

  return (
    // Full screen, leave room below the details for the map to show.
    <View style={[styles.gap, fullscreen && showMap && styles.fullRoom]}>
      {showMap && aircraft ? (
        <View style={fullscreen ? styles.mapFull : styles.mapCard}>
          <FlightMap lat={aircraft.lat} lon={aircraft.lon} track={aircraft.track} opacity={isLight ? 0.45 : 0.32} />
        </View>
      ) : null}
      <View style={styles.top}>
        <View style={styles.headerCol}>{header}</View>
        {loading && !aircraft ? <ActivityIndicator color={colors.textFaint} /> : null}
        {progress?.remainingMs != null ? (
          <View style={styles.leftBlock}>
            <Text style={[styles.left, { color: colors.accentText, fontFamily: fonts.bold }]}>{formatLeft(progress.remainingMs)}</Text>
            <Text style={[styles.leftLabel, { color: colors.textFaint, fontFamily: fonts.medium }]}>left</Text>
          </View>
        ) : null}
      </View>

      {aircraft === null ? (
        <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          {data.departedAt
            ? 'Out of range or landed - it isn’t being seen right now.'
            : 'Not in the air right now. Live tracking only sees flights that are flying - check in to wait for take-off.'}
        </Text>
      ) : null}

      {aircraft && route ? (
        <>
          <View style={styles.routeRow}>
            <Text style={[styles.code, { color: colors.text, fontFamily: fonts.heavy }]}>{route.origin.iata}</Text>
            <RouteBar fraction={progress?.fraction ?? 0} />
            <Text style={[styles.code, { color: colors.text, fontFamily: fonts.heavy }]}>{route.destination.iata}</Text>
          </View>
          <View style={styles.cities}>
            <Text style={[styles.city, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
              {route.origin.city}
            </Text>
            <Text style={[styles.city, styles.cityRight, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
              {route.destination.city}
              {lands ? `, lands ${formatClock(lands)}` : ''}
            </Text>
          </View>
        </>
      ) : null}

      {aircraft && !route ? (
        <Text style={[styles.note, { color: colors.textMuted, fontFamily: fonts.regular }]}>
          Flying - its route isn’t known, so no arrival estimate.
        </Text>
      ) : null}

      {aircraft && (expanded || fullscreen) ? (
        <View style={styles.stats}>
          <Stat label="Altitude" value={aircraft.altitudeFt != null ? `${aircraft.altitudeFt.toLocaleString()} ft` : 'Ground'} />
          <Stat label="Speed" value={aircraft.groundSpeedKt != null ? `${Math.round(aircraft.groundSpeedKt * 1.852)} km/h` : '-'} />
          <Stat label="Aircraft" value={[aircraft.type, aircraft.registration].filter(Boolean).join(GAP) || '-'} />
          {progress ? <Stat label="Distance left" value={`${Math.round(progress.remainingKm).toLocaleString()} km`} /> : null}
        </View>
      ) : null}

      {data.departedAt && open ? (
        <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Took off {formatClock(data.departedAt)}
        </Text>
      ) : null}

      {error ? <Text style={[styles.note, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}
      {showMap ? <Text style={[styles.attribution, { color: colors.textFaint, fontFamily: fonts.regular }]}>{MAP_ATTRIBUTION}</Text> : null}
    </View>
  );
}

/**
 * Checked in, still on the ground: the route if it's known, what's been seen
 * (at the gate, taxiing, or nothing yet), and that it's waiting for take-off.
 */
function CheckinBody({
  data,
  aircraft,
  header,
  open,
}: {
  data: FlightData;
  aircraft: Aircraft | null | undefined;
  header: React.ReactNode;
  open: boolean;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const route = data.route;
  const status = !aircraft
    ? 'Waiting for take-off'
    : (aircraft.groundSpeedKt ?? 0) > 5
      ? 'Taxiing - take-off soon'
      : 'At the gate';
  return (
    <View style={styles.gap}>
      <View style={styles.top}>
        <View style={styles.headerCol}>{header}</View>
        <Surface material="accent" radius={16} style={styles.badge}>
          <PlaneTakeoff size={15} color={colors.accentInk} />
          <Text style={[styles.badgeLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>Checked in</Text>
        </Surface>
      </View>
      {route ? (
        <>
          <View style={styles.routeRow}>
            <Text style={[styles.code, { color: colors.text, fontFamily: fonts.heavy }]}>{route.origin.iata}</Text>
            <RouteBar fraction={0} />
            <Text style={[styles.code, { color: colors.text, fontFamily: fonts.heavy }]}>{route.destination.iata}</Text>
          </View>
          <View style={styles.cities}>
            <Text style={[styles.city, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
              {route.origin.city}
            </Text>
            <Text style={[styles.city, styles.cityRight, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
              {route.destination.city}
            </Text>
          </View>
        </>
      ) : null}
      <Text style={[styles.status, { color: colors.text, fontFamily: fonts.semibold }]}>{status}</Text>
      {open ? (
        <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Leaf keeps checking while it’s running and lets you know when it’s up.
          {data.checkedAt ? ` Last looked ${formatAgoShort(now - data.checkedAt)}.` : ''}
        </Text>
      ) : null}
    </View>
  );
}

/** The route as a line: filled in the accent up to the plane, which sits where it is now. */
function RouteBar({ fraction }: { fraction: number }) {
  const colors = useColors();
  const width = useSharedValue(0);
  // The fill and the plane glide together as the flight moves.
  const eased = useSmoothFraction(fraction, 900);
  const planeStyle = useAnimatedStyle(() => ({ left: Math.max(0, eased.value * width.value - 11) }));
  return (
    <View style={styles.bar} onLayout={(e: LayoutChangeEvent) => { width.value = e.nativeEvent.layout.width; }}>
      <View style={[styles.track, { backgroundColor: colors.borderStrong }]}>
        <ProgressFill fraction={fraction} color={colors.accent} style={styles.trackFill} duration={900} />
      </View>
      <Animated.View style={[styles.plane, planeStyle]}>
        <PlaneGlyph size={22} color={colors.accent} heading={90} />
      </Animated.View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statLabel, { color: colors.textFaint, fontFamily: fonts.medium }]}>{label}</Text>
      <Text style={[styles.statValue, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

/** The flight box, with Track (now) or Check in (wait for take-off). */
function FlightInput({
  onSubmit,
  initial = '',
  initialMode = 'track',
}: {
  onSubmit: (query: string, mode: Mode) => void;
  initial?: string;
  initialMode?: Mode;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(initial);
  const [mode, setMode] = useState<Mode>(initialMode);
  const valid = !!parseQuery(text);
  const submit = () => {
    if (!valid) return;
    haptics.step();
    onSubmit(text.trim().toUpperCase(), mode);
  };
  return (
    <View style={styles.gap}>
      <Surface material="inset" radius={22} style={styles.search}>
        <Search size={16} color={colors.textFaint} />
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="go"
          placeholder="Flight or plane - QF72, VH-EBK"
          placeholderTextColor={colors.textFaint}
          style={[styles.searchInput, { color: colors.text, fontFamily: fonts.regular }]}
        />
      </Surface>
      <View style={styles.modeRow}>
        {(['track', 'checkin'] as const).map((m) => (
          <PressableSurface
            key={m}
            material={mode === m ? 'accent' : 'inset'}
            radius={16}
            style={styles.modeChip}
            onPress={() => {
              haptics.step();
              setMode(m);
            }}
          >
            <Text style={[styles.buttonLabel, { color: mode === m ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
              {m === 'track' ? 'Track' : 'Check in'}
            </Text>
          </PressableSurface>
        ))}
        <View style={styles.fill} />
        <PressableSurface material={valid ? 'accent' : 'inset'} radius={16} style={[styles.modeChip, !valid && styles.dim]} onPress={submit}>
          <Text style={[styles.buttonLabel, { color: valid ? colors.accentInk : colors.textFaint, fontFamily: fonts.semibold }]}>Go</Text>
        </PressableSurface>
      </View>
      <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>
        {mode === 'track'
          ? 'Follows it if it’s in the air now.'
          : 'Waits at the gate and starts tracking the moment it takes off.'}
      </Text>
    </View>
  );
}

function FlightSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as FlightData;
  const colors = useColors();
  const fonts = useFontFamily();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <SettingRow label={data.query ? `Tracking ${data.query}` : 'Tracking'}>
        <SmallButton selected={editing} onPress={() => setEditing((open) => !open)}>
          <Text style={[styles.buttonLabel, { color: editing ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>Change</Text>
        </SmallButton>
      </SettingRow>
      {editing ? (
        <FlightInput
          initial={data.query ?? ''}
          initialMode={data.mode ?? 'track'}
          onSubmit={(query, mode) => {
            setEditing(false);
            update(resetFor(query, mode));
          }}
        />
      ) : null}
      {isWaiting(data) ? (
        <SettingRow label="Checked in">
          <SmallButton onPress={() => update({ mode: 'track' })}>
            <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Track now</Text>
          </SmallButton>
        </SettingRow>
      ) : null}
      <SettingRow label="Update tracking every">
        {TRACK_EVERY_OPTIONS.map((sec) => {
          const selected = (data.trackEverySec ?? DEFAULT_TRACK_EVERY_SEC) === sec;
          return (
            <SmallButton key={sec} selected={selected} onPress={() => update({ trackEverySec: sec })}>
              <Text style={[styles.buttonLabel, { color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                {sec < 60 ? `${sec}s` : '1m'}
              </Text>
            </SmallButton>
          );
        })}
      </SettingRow>
      <SettingRow label="Check-in looks every">
        {CHECKIN_EVERY_OPTIONS.map((min) => {
          const selected = (data.checkinEveryMin ?? DEFAULT_CHECKIN_EVERY_MIN) === min;
          return (
            <SmallButton key={min} selected={selected} onPress={() => update({ checkinEveryMin: min })}>
              <Text style={[styles.buttonLabel, { color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                {min}m
              </Text>
            </SmallButton>
          );
        })}
      </SettingRow>
      <SettingRow label="Terrain map when expanded">
        <SmallButton selected={data.showMap !== false} onPress={() => update({ showMap: data.showMap === false })}>
          <Text style={[styles.buttonLabel, { color: data.showMap !== false ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
            {data.showMap !== false ? 'On' : 'Off'}
          </Text>
        </SmallButton>
      </SettingRow>
    </>
  );
}

export const flightWidget: WidgetDefinition = {
  polls: true,
  type: 'flight',
  name: 'Flight',
  Icon: Plane,
  title: (card: RootCard) => (card.data as FlightData).query ?? 'Flight',
  Body: FlightBody,
  Settings: FlightSettings,
  summary: (card: RootCard) => {
    const data = card.data as FlightData;
    if (!data.query) return 'Track a flight';
    if (isWaiting(data)) {
      const route = data.route ? `${data.route.origin.iata} → ${data.route.destination.iata}${GAP}` : '';
      return `${route}checked in, waiting for take-off`;
    }
    if (data.aircraft === null) return 'Not in the air';
    if (data.aircraft && data.route) {
      const p = flightProgress(data.aircraft, data.route);
      const left = p.remainingMs != null ? `${GAP}${formatLeft(p.remainingMs)} left` : '';
      return `${data.route.origin.iata} → ${data.route.destination.iata}${left}`;
    }
    return 'Tracking…';
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  // The map fills the whole card behind everything (the card's padding is 20 / 18).
  mapCard: {
    position: 'absolute',
    left: -20,
    right: -20,
    top: -18,
    bottom: -18,
  },
  mapFull: {
    position: 'absolute',
    left: -20,
    right: -20,
    top: -8,
    bottom: -32,
  },
  fullRoom: {
    minHeight: 480,
  },
  attribution: {
    fontSize: 9,
    textAlign: 'right',
    marginTop: -6,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 12,
  },
  badgeLabel: {
    fontSize: 13,
  },
  status: {
    fontSize: 17,
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modeChip: {
    height: 34,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  fill: {
    flex: 1,
  },
  dim: {
    opacity: 0.5,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerCol: {
    flex: 1,
  },
  leftBlock: {
    alignItems: 'flex-end',
  },
  left: {
    fontSize: 30,
    letterSpacing: -0.5,
  },
  leftLabel: {
    fontSize: 12,
    marginTop: -4,
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  code: {
    fontSize: 22,
  },
  bar: {
    flex: 1,
    height: 24,
    justifyContent: 'center',
  },
  track: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  trackFill: {
    height: 3,
  },
  plane: {
    position: 'absolute',
    top: 1,
  },
  cities: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: -6,
  },
  city: {
    flexShrink: 1,
    fontSize: 12,
  },
  cityRight: {
    textAlign: 'right',
  },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 10,
  },
  stat: {
    width: '50%',
    gap: 2,
  },
  statLabel: {
    fontSize: 11,
  },
  statValue: {
    fontSize: 15,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  buttonLabel: {
    fontSize: 13,
  },
});
