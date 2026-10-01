import { memo, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Polyline, Text as SvgText, TSpan } from 'react-native-svg';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import type { StopTimetable } from '@/native/transit';
import { breakAtLandmark } from '@/root/widgets/commute/buses';
import { projector, type XY } from '@/root/widgets/commute/railGeometry';
import type { Upcoming } from '@/root/widgets/commute/store';

/** The view is never tighter than this (metres across). */
const MIN_SPAN_M = 1200;
/** ...nor wider than this: a bus further out than it stays off the map. */
const MAX_SPAN_M = 6000;
/** Buses further than this from the stop aren't drawn. */
const HORIZON_S = 25 * 60;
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

type MapRoute = { route: string; headsign: string; color: string; path: { at: XY; before: number; name: string }[] };

/** The map's still part - grid, each route's way in and its stops - drawn again only when the framing changes, not every tick. */
const BusMapBase = memo(function BusMapBase({ routes, width, height, reach, scale }: { routes: MapRoute[]; width: number; height: number; reach: number; scale: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const px = ([x, y]: XY): XY => [width / 2 + x * scale, height / 2 + y * scale];
  const points = (path: { at: XY }[]) => path.map((p) => px(p.at).map((v) => v.toFixed(1)).join(',')).join(' ');
  // Grid: 250 m squares when close in, 1 km when wide.
  const gridM = reach <= 1500 ? 250 : reach <= 3000 ? 500 : 1000;
  const gridSteps = width > 0 ? Math.ceil(Math.max(width, height) / scale / 2 / gridM) : 0;
  const grid = Array.from({ length: gridSteps * 2 + 1 }, (_, i) => (i - gridSteps) * gridM);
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
          {routes.map((r) => (
            <Polyline key={`${r.route}-${r.headsign}`} points={points(r.path)} fill="none" stroke={r.color} strokeOpacity={0.55} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {routes.map((r) => {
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
                  {room && stop.name ? (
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
export function BusMap({ table, rows, now, height = 190, zoom = 1 }: { table: StopTimetable; rows: Upcoming[]; now: number; height?: number; zoom?: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [width, setWidth] = useState(0);

  const routes = useMemo(() => {
    if (!table.approach?.length || !table.lat || !table.lon) return null;
    const project = projector(table.lat, table.lon);
    return table.approach.map((a) => ({
      route: a.route,
      headsign: a.headsign,
      dwell: a.dwell ?? 0,
      color: routeColor(a.route),
      path: a.points.map(([lat, lon, before, name]) => ({ at: project([lat, lon]), before, name })),
    }));
  }, [table]);

  if (!routes) return null;

  const buses = rows
    .filter((row) => row.kind === 'bus')
    .flatMap((row) => {
      const away = Math.max(0, (row.time - now) / 1000);
      if (away > HORIZON_S) return [];
      const match = routes.find((r) => r.route === row.route && r.headsign === row.destination) ?? routes.find((r) => r.route === row.route);
      const at = match ? pointAt(match.path, away, match.dwell) : null;
      return match && at ? [{ id: row.key, at, route: match.route, color: match.color, minutes: Math.ceil(away / 60) }] : [];
    });

  // Frame the buses being shown, with a little room; always the stop in the middle.
  const farthest = Math.max(0, ...buses.map((b) => Math.max(Math.abs(b.at[0]), Math.abs(b.at[1]))));
  const reach = Math.min(MAX_SPAN_M / 2, Math.max(MIN_SPAN_M / 2, farthest * 1.2)) / zoom;
  const scale = width > 0 ? Math.min(width, height) / (2 * reach * 1.12) : 0;
  const px = ([x, y]: XY): XY => [width / 2 + x * scale, height / 2 + y * scale];

  const [cx, cy] = px([0, 0]);

  return (
    <View style={[styles.map, { height }]} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} pointerEvents="none">
      {width > 0 ? (
        <Svg width={width} height={height}>
          <BusMapBase routes={routes} width={width} height={height} reach={reach} scale={scale} />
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
          {buses.map((b) => (
            <G key={b.id}>
              <Circle cx={px(b.at)[0]} cy={px(b.at)[1]} r={9} fill={b.color} opacity={0.25} />
              <Circle cx={px(b.at)[0]} cy={px(b.at)[1]} r={5} fill={b.color} stroke={colors.backgroundSolid} strokeWidth={1.5} />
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

const styles = StyleSheet.create({
  map: {
    borderRadius: 14,
    overflow: 'hidden',
  },
});
