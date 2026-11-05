import { ChevronDown, ChevronUp, GripVertical, Minus, Pencil, Plus, Search, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { newId } from '@/utils/newId';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { getRouteTimetable, searchStops, type RouteTimetable, type TransitStop } from '@/native/transit';
import { Chip, ChipRow, SettingRow, SmallButton } from '@/root/settingsParts';
import { routeDirections } from '@/root/widgets/commute/routeFinder';
import { ensureTimetable, MAP_ZOOMS, loadBusStops, useCommuteStore, type BusStop, type CommuteGroup, type CommuteStop, type TrainStop } from '@/root/widgets/commute/store';
import { lineEnds, lineStations, stationLabel, TRAIN_LINES } from '@/root/widgets/commute/trains';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { styles } from '@/root/widgets/commute/ui/styles';

/** One stop: a row to reorder it, tapping the pencil opens its details (group, direction, routes, zoom, remove). */
export function StopSetting({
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
          runOnJS(haptics.grow)();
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

export function TrainPicker({ onPick }: { onPick: (stop: TrainStop) => void }) {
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

export function BusPicker({ onPick }: { onPick: (stop: BusStop) => void }) {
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
