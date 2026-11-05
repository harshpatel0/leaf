import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { useNowSeconds } from '@/hooks/useNow';
import { BusMap } from '@/root/widgets/commute/BusMap';
import { RailMap } from '@/root/widgets/commute/RailMap';
import { MAP_TICK_MS } from '@/root/widgets/commute/useGlide';
import { busesLeft, trainBoard, trainsLeft, upcomingFor, type CommuteState, type CommuteStop } from '@/root/widgets/commute/store';
import { haptics } from '@/utils/haptics';
import { styles } from '@/root/widgets/commute/ui/styles';

/** One stop's map: trains on their line, or the buses due on their way in. */
export const StopMap = memo(function StopMap({ stop, state, now, height, still = false, ticking = true }: { stop: CommuteStop; state: Pick<CommuteState, 'trains' | 'buses' | 'alerts' | 'busLive' | 'railStops'>; now: number; height: number; /** Off screen (a neighbour in the carousel): placed at each tick, not animated, and no per-second redraw. */ still?: boolean; /** The card is in view: the map keeps its own per-second clock (the card's text doesn't). */ ticking?: boolean }) {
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
export function MapCarousel({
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
