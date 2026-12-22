import { memo, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Polyline, Text as SvgText, TSpan } from 'react-native-svg';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { getRouteTimetable, type StopTimetable } from '@/native/transit';
import { breakAtLandmark } from '@/root/widgets/commute/buses';
import { fitView, projector, viewMetres, viewPx, type MapView, type XY } from '@/root/widgets/commute/railGeometry';
import type { Upcoming } from '@/root/widgets/commute/store';
import { useGlide } from '@/root/widgets/commute/useGlide';
import { createStyles } from '@/ui/styles';

/** The view is never tighter than this (metres across). */
const MIN_SPAN_M = 1200;
/** ...nor wider than this: a bus further out than it stays off the map. */
const MAX_SPAN_M = 6000;
/** Buses further than this from the stop aren't drawn. */
const HORIZON_S = 40 * 60;
const ROUTE_COLORS = ['#3B82F6', '#F59E0B', '#10B981', '#EF4444', '#A855F7', '#06B6D4', '#EC4899', '#84CC16'];

const routeColor = (route: string) => {
  let hash = 0;
  for (let i = 0; i < route.length; i++) hash = (hash * 31 + route.charCodeAt(i)) >>> 0;
  return ROUTE_COLORS[hash % ROUTE_COLORS.length];
};

/** Where a bus `away` seconds from the stop is, walking back along its route's stops: straight between the two stops either side of it, by time. */
function pointAt(path: { at: XY; before: number; name: string }[], departsIn: number, dwell: number): XY | null {
  // Seconds until it reaches the stop; a bus laying over there is already here.
  const away = departsIn - dwell;
  if (away <= 0 && path.length > 0) return path[path.length - 1].at;
  if (path.length === 0) return null;
  // A route that starts at this stop: its bus waits here until it leaves.
  if (path.length === 1) return path[0].at;
  if (away > path[0].before) return null;
  for (let i = 0; i < path.length - 1; i++) {
    const from = path[i];
    const to = path[i + 1];
    if (away <= from.before && away >= to.before) {
      const span = from.before - to.before;
      const t = span > 0 ? (from.before - away) / span : 1;
      return [from.at[0] + (to.at[0] - from.at[0]) * t, from.at[1] + (to.at[1] - from.at[1]) * t];
    }
  }
  return path[path.length - 1].at;
}

/** Past this long since a fix, a bus stops being moved on from it (the feed has gone quiet). */
const COAST_S = 75;

/**
 * Where a GPS point sits along a route's way in: the seconds the timetable says the bus still has to
 * reach the stop from there, and how far the point is from the path (metres). Null for a path with no length.
 */
function snapToPath(path: { at: XY; before: number }[], point: XY): { away: number; distance: number } | null {
  let best: { away: number; distance: number } | null = null;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = path[i].at;
    const [bx, by] = path[i + 1].at;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) continue;
    const t = Math.max(0, Math.min(1, ((point[0] - ax) * dx + (point[1] - ay) * dy) / len2));
    const distance = Math.hypot(point[0] - (ax + t * dx), point[1] - (ay + t * dy));
    if (!best || distance < best.distance) best = { away: path[i].before + (path[i + 1].before - path[i].before) * t, distance };
  }
  return best;
}

/** A route that starts at the stop: the trip that brings its bus in (stops before the stop, furthest first) and how long the bus usually waits there. */
interface Feeder {
  points: [number, number, number, string][];
  /** Seconds between that bus arriving and leaving again. */
  layover: number;
}

/** A trip counts as ending "here" when its last stop is within this of the stop (the other stand, across the road). */
const HERE_M = 300;
const FEEDER_MAX_S = 45 * 60;
const DEFAULT_LAYOVER_S = 5 * 60;
const feeders = new Map<string, Promise<Feeder | null>>();

/**
 * Where the buses of a route that starts at this stop come from: they arrive on the route's other trips ending
 * here, so the longest of those is the way in, and the usual gap between an arrival and the next departure is the layover.
 */
function findFeeder(table: StopTimetable, route: string): Promise<Feeder | null> {
  const key = `${table.id}|${route}`;
  let found = feeders.get(key);
  if (!found) {
    found = getRouteTimetable(route)
      .then((timetable): Feeder | null => {
        if (!timetable) return null;
        const project = projector(table.lat as number, table.lon as number);
        const near = timetable.stops.map((s) => {
          const [x, y] = project([s[3], s[4]]);
          return Math.hypot(x, y) <= HERE_M;
        });
        let longest: (typeof timetable.trips)[number] | null = null;
        const arrivals: { s: number; at: number }[] = [];
        const departures = new Map<number, number[]>();
        for (const trip of timetable.trips) {
          if (trip.t.length < 2) continue;
          if (near[trip.t[trip.t.length - 1][0]]) {
            arrivals.push({ s: trip.s, at: trip.t[trip.t.length - 1][1] });
            if (!longest || trip.t.length > longest.t.length) longest = trip;
          }
          if (near[trip.t[0][0]]) departures.set(trip.s, [...(departures.get(trip.s) ?? []), trip.t[0][2]]);
        }
        if (!longest) return null;
        const arrived = longest.t[longest.t.length - 1][1];
        const points: Feeder['points'] = [];
        for (const [stop, , departs] of longest.t.slice(0, -1)) {
          const before = arrived - departs;
          if (before <= 0 || before > FEEDER_MAX_S) continue;
          const s = timetable.stops[stop];
          points.push([s[3], s[4], before, s[2]]);
        }
        if (points.length === 0) return null;
        const gaps: number[] = [];
        for (const a of arrivals) {
          const next = (departures.get(a.s) ?? []).filter((d) => d >= a.at).sort((x, y) => x - y)[0];
          if (next !== undefined) gaps.push(next - a.at);
        }
        gaps.sort((x, y) => x - y);
        const layover = gaps.length > 0 ? gaps[Math.floor(gaps.length / 2)] : DEFAULT_LAYOVER_S;
        return { points, layover: Math.max(0, Math.min(40 * 60, layover)) };
      })
      .catch(() => null);
    feeders.set(key, found);
  }
  return found;
}

type MapRoute = { route: string; headsign: string; dwell: number; color: string; path: { at: XY; before: number; name: string }[]; away: { at: XY; after: number; name: string }[] };

/** Where a bus is that left the stop `since` seconds ago: along the stops after it, by time (null once past the last one). */
function pointAfter(away: { at: XY; after: number }[], since: number): XY | null {
  let from: { at: XY; after: number } = { at: [0, 0], after: 0 };
  for (const to of away) {
    if (since <= to.after) {
      const span = to.after - from.after;
      const t = span > 0 ? (since - from.after) / span : 1;
      return [from.at[0] + (to.at[0] - from.at[0]) * t, from.at[1] + (to.at[1] - from.at[1]) * t];
    }
    from = to;
  }
  return null;
}

/** The map's still part - grid, each route's way in and its stops - drawn again only when the framing changes, not every tick. */
const BusMapBase = memo(function BusMapBase({ routes, width, height, scale, cx, cy, ox, oy }: { routes: MapRoute[]; width: number; height: number } & MapView) {
  const colors = useColors();
  const fonts = useFontFamily();
  const view: MapView = { scale, cx, cy, ox, oy };
  const px = (p: XY): XY => viewPx(view, p);
  const reach = Math.max(width, height) / view.scale / 2;
  const points = (path: { at: XY }[]) => path.map((p) => px(p.at).map((v) => v.toFixed(1)).join(',')).join(' ');
  // Grid: 250 m squares when close in, 1 km when wide.
  const gridM = reach <= 1500 ? 250 : reach <= 3000 ? 500 : 1000;
  const [west, north] = viewMetres(view, 0, 0);
  const [east, south] = viewMetres(view, width, height);
  const first = Math.ceil(Math.min(west, north) / gridM);
  const last = Math.floor(Math.max(east, south) / gridM);
  const grid = Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * gridM);
  const named = new Set<string>();
  return (
    <>
          <G opacity={0.35}>
            {grid.map((m) => {
              const [gx] = px([m, 0]);
              const [, gy] = px([0, m]);
              return (
                <G key={m}>
                  <Line x1={gx} y1={0} x2={gx} y2={height} stroke={colors.border} strokeWidth={StyleSheet.hairlineWidth} />
                  <Line x1={0} y1={gy} x2={width} y2={gy} stroke={colors.border} strokeWidth={StyleSheet.hairlineWidth} />
                </G>
              );
            })}
          </G>
          {routes.map((r) =>
            r.away.length > 0 ? (
              <Polyline key={`away-${r.route}-${r.headsign}`} points={points([{ at: [0, 0] as XY }, ...r.away])} fill="none" stroke={r.color} strokeOpacity={0.3} strokeWidth={2} strokeDasharray="4 4" strokeLinecap="round" />
            ) : null,
          )}
          {routes.map((r) => (
            <Polyline key={`${r.route}-${r.headsign}`} points={points(r.path)} fill="none" stroke={r.color} strokeOpacity={0.55} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {routes.map((r) => {
            // Routes share stops: the same name at the same spot is drawn once (a second copy underneath is invisible, but costs a native text view).
            // The "room" test below is unchanged, so which stops get a name doesn't move.
            // The route's stops: a dot each, named where there's room (not crowding the one before).
            let lastLabel: XY | null = null;
            return r.path.slice(0, -1).map((stop, i) => {
              const [x, y] = px(stop.at);
              if (x < -10 || x > width + 10 || y < -10 || y > height + 10) return null;
              const room = !lastLabel || Math.hypot(x - lastLabel[0], y - lastLabel[1]) > 34;
              if (room && stop.name) lastLabel = [x, y];
              return (
                <G key={`${r.route}-${r.headsign}-${i}`}>
                  <Circle cx={x} cy={y} r={2.5} fill={colors.backgroundSolid} stroke={r.color} strokeWidth={1.25} />
                  {room && stop.name && !named.has(`${stop.name}|${x.toFixed(1)}|${y.toFixed(1)}`) && named.add(`${stop.name}|${x.toFixed(1)}|${y.toFixed(1)}`) ? (
                    <SvgText x={x + 5} y={y + 3} fontSize={8} fontFamily={fonts.medium} fill={colors.textMuted}>
                      {breakAtLandmark(stop.name)
                        .split('\n')
                        .map((line, n) => (
                          <TSpan key={n} x={x + 5} dy={n === 0 ? 0 : 9}>
                            {line}
                          </TSpan>
                        ))}
                    </SvgText>
                  ) : null}
                </G>
              );
            });
          })}
    </>
  );
});

/**
 * The stop on a wireframe of the streets buses come in by: a faint grid, each route's last stretch
 * before the stop, and the buses due - placed by the timetable, steadily along the way between the
 * two stops either side of where it should be by now (nothing here is tracked), each labelled with
 * its route and minutes away.
 */
type BusMapProps = { table: StopTimetable; rows: Upcoming[]; /** Buses that have already left this stop (timetable). */ left?: Upcoming[]; now: number; /** The live clock for the minute labels (positions move on the slower `now`). */ clock?: number; height?: number; zoom?: number; /** Not on screen: no animation between ticks. */ still?: boolean };

export const BusMap = memo(function BusMap(props: BusMapProps) {
  const { table } = props;
  // Routes that start at this stop have no way in on the stop's own extract: their feeder trips are read from the route's timetable.
  const [fed, setFed] = useState<Record<string, Feeder>>({});
  useEffect(() => {
    let cancelled = false;
    for (const a of table.approach ?? []) {
      if (a.points.length > 1) continue;
      void findFeeder(table, a.route).then((feeder) => {
        if (feeder && !cancelled) setFed((was) => (was[a.route] === feeder ? was : { ...was, [a.route]: feeder }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [table]);

  const routes = useMemo(() => {
    if (!table.approach?.length || !table.lat || !table.lon) return null;
    const project = projector(table.lat, table.lon);
    return table.approach.map((a) => {
      const feeder = a.points.length <= 1 ? fed[a.route] : undefined;
      const points = feeder ? [...feeder.points, [table.lat as number, table.lon as number, 0, table.name] as [number, number, number, string]] : a.points;
      return {
        route: a.route,
        headsign: a.headsign,
        dwell: feeder ? feeder.layover : (a.dwell ?? 0),
        color: routeColor(a.route),
        path: points.map(([lat, lon, before, name]) => ({ at: project([lat, lon]), before, name })),
        away: (a.away ?? []).map(([lat, lon, after, name]) => ({ at: project([lat, lon]), after, name })),
      };
    });
  }, [table, fed]);

  return routes ? <BusMapDrawn {...props} routes={routes} /> : null;
});

function BusMapDrawn({ table, rows, left = [], now, clock = now, height = 190, zoom = 1, still = false, routes }: BusMapProps & { routes: MapRoute[] }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [width, setWidth] = useState(0);

  const project = projector(table.lat as number, table.lon as number);
  const buses = rows
    .filter((row) => row.kind === 'bus')
    .flatMap((row) => {
      const away = Math.max(0, (row.time - now) / 1000);
      if (away > HORIZON_S) return [];
      const match = routes.find((r) => r.route === row.route && r.headsign === row.destination) ?? routes.find((r) => r.route === row.route);
      // A tracked bus: its GPS fix is a real frame - snapped onto the route, then moved on along it by the timetable's timings
      // until the next fix corrects it (a bus held up shows as soon as the fix says so). The rest are placed by the timetable alone.
      let at: XY | null = null;
      if (row.position) {
        const fix = project(row.position);
        const snap = match ? snapToPath(match.path, fix) : null;
        if (match && snap) {
          // A bus is never off its route (the GPS or the drawn path is a little out): the fix is snapped to the nearest point along it.
          const since = Math.min(COAST_S, Math.max(0, (now - (row.positionAt ?? now)) / 1000));
          at = pointAt(match.path, Math.max(0, snap.away - since) + match.dwell, match.dwell);
        } else {
          // No route to sit on: drawn where the fix is.
          at = match ? pointAt(match.path, away, match.dwell) : fix;
        }
      } else if (match) {
        at = pointAt(match.path, away, match.dwell);
      }
      const color = match?.color ?? routeColor(row.route);
      return at ? [{ id: row.key, at, route: row.route, color, minutes: Math.max(0, Math.ceil((row.time - clock) / 60_000)), gps: !!row.position }] : [];
    });

  // Buses that have just left: on along the stops after this one (nothing is tracked past the stop, so by the timetable).
  const gone = left.flatMap((row) => {
    const since = (now - row.time) / 1000;
    const match = routes.find((r) => r.route === row.route && r.headsign === row.destination) ?? routes.find((r) => r.route === row.route);
    const at = match ? pointAfter(match.away, since) : null;
    return match && at ? [{ id: row.key, at, route: match.route, color: match.color, minutes: Math.max(1, Math.round((clock - row.time) / 60_000)) }] : [];
  });

  // Frame the stop and the buses being shown across the whole container (the farthest kept within MAX_SPAN_M of the stop).
  // From where the buses are, not where they're drawn mid-glide: the frame holds still between ticks, so the grid and
  // routes underneath aren't redrawn with every step.
  const within = MAX_SPAN_M / 2;
  const framed: XY[] = [[0, 0], ...gone.map((b): XY => b.at), ...buses.map((b): XY => [Math.max(-within, Math.min(within, b.at[0])), Math.max(-within, Math.min(within, b.at[1]))])];
  const view = fitView(framed, width, height, { minSpan: MIN_SPAN_M, zoom, pad: { left: 20, right: 56, top: 22, bottom: 16 } });
  const px = (p: XY): XY => viewPx(view, p);

  // Slide each bus from where it was drawn to where it is now (so a tick or a new fix moves it, not jumps it).
  const glided = useGlide({ ...Object.fromEntries(buses.map((b) => [b.id, b.at])), ...Object.fromEntries(gone.map((b) => [`gone-${b.id}`, b.at])) }, !still);
  for (const b of buses) b.at = glided[b.id] ?? b.at;
  for (const b of gone) b.at = glided[`gone-${b.id}`] ?? b.at;

  const [cx, cy] = px([0, 0]);

  return (
    <View style={[styles.map, { height }]} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} pointerEvents="none">
      {width > 0 ? (
        <Svg width={width} height={height}>
          <BusMapBase routes={routes} width={width} height={height} {...view} />
          <Circle cx={cx} cy={cy} r={6} fill={colors.backgroundSolid} stroke={colors.accent} strokeWidth={2.5} />
          <SvgText x={cx + 10} y={cy + 3.5} fontSize={11} fontFamily={fonts.bold} fill={colors.text}>
            {breakAtLandmark(table.name)
              .split('\n')
              .map((line, n) => (
                <TSpan key={n} x={cx + 10} dy={n === 0 ? 0 : 12}>
                  {line}
                </TSpan>
              ))}
          </SvgText>
          {gone.map((b) => (
            <G key={b.id} opacity={0.6}>
              <Circle cx={px(b.at)[0]} cy={px(b.at)[1]} r={4.5} fill={colors.backgroundSolid} stroke={b.color} strokeWidth={1.5} strokeDasharray="2 2" />
              <SvgText x={px(b.at)[0]} y={px(b.at)[1] - 10} fontSize={9} fontFamily={fonts.medium} fill={colors.textMuted} textAnchor="middle">
                {`${b.route} · ${b.minutes}m ago`}
              </SvgText>
            </G>
          ))}
          {buses.map((b) => (
            <G key={b.id}>
              <Circle cx={px(b.at)[0]} cy={px(b.at)[1]} r={9} fill={b.color} opacity={0.25} />
              <Circle cx={px(b.at)[0]} cy={px(b.at)[1]} r={b.gps ? 6 : 5} fill={b.color} stroke={b.gps ? colors.text : colors.backgroundSolid} strokeWidth={b.gps ? 2 : 1.5} />
              <SvgText x={px(b.at)[0]} y={px(b.at)[1] - 12} fontSize={10} fontFamily={fonts.heavy} fill={colors.text} textAnchor="middle">
                {`${b.route} · ${b.minutes === 0 ? 'now' : `${b.minutes}m`}`}
              </SvgText>
            </G>
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

const styles = createStyles({
  map: {
    borderRadius: 14,
    overflow: 'hidden',
  },
});
