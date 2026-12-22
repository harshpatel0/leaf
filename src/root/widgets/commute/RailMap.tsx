import { memo, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Polygon, Polyline, Text as SvgText } from 'react-native-svg';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { atLineEnd, fitView, key, layOut, projector, trainDirection, trainPoint, trainPointAfter, TURNAROUND_S, viewMetres, viewPx, type MapView, type XY } from '@/root/widgets/commute/railGeometry';
import { RAIL_LINES } from '@/root/widgets/commute/railLines';
import { useGlide } from '@/root/widgets/commute/useGlide';
import { lineStations, servesJourney, stationLabel, type TrainDeparture } from '@/root/widgets/commute/trains';
import { createStyles } from '@/ui/styles';

/** Stations either side of the watched one that the view frames. */
const FRAME_STATIONS = 3;
/** The view is never tighter than this (metres across). */
const MIN_SPAN_M = 2500;
/** Grid squares, metres. */
const GRID_M = 1000;
/** Trains further out than this aren't drawn (they'd sit at the far end). */
const HORIZON_S = 25 * 60;
/** Seconds apart of the two points that give a train's heading. */
const HEADING_S = 15;
/** A train that has left is followed this many stations on (after that it's off the map). */
const LEFT_STOPS = 2;

/**
 * The watched station on a wireframe of the network: a faint kilometre grid,
 * every line faintly in its colour, the watched line bold with its stations,
 * and the trains coming in both ways - placed from their live departure times
 * and the timetable's running times (Transperth doesn't publish where trains
 * are), each with an arrow the way it's going. With `towards`, trains that
 * don't take you there are dimmed.
 */
type RailMapProps = {
  line: string;
  station: string;
  towards?: string | null;
  departures: TrainDeparture[];
  /** Trains that have already left the station (from the timetable), shown running on from it. */
  left?: TrainDeparture[];
  now: number;
  /** The live clock: the minute labels read it, so they say what the card's text says, while positions move on the slower `now`. */
  clock?: number;
  height?: number;
  /** 1 is framed automatically; 2 is twice as close. */
  zoom?: number;
  /** Not on screen: no animation between ticks. */
  still?: boolean;
};

/** The network around the watched station: the line's layout, the other lines, the stations framed. */
function useRailScene(line: string, station: string) {
  return useMemo(() => {
    const data = RAIL_LINES[line];
    const order = lineStations(line);
    const here = order.findIndex((s) => key(s) === key(station));
    if (!data || here < 0) return null;
    const project = projector(data.stations[here][0], data.stations[here][1]);
    const layout = layOut(line, project);
    const others = Object.entries(RAIL_LINES)
      .filter(([name]) => name !== line)
      .map(([name, other]) => ({ name, color: other.color, track: other.shape.map(project) }));
    // Frame the stations either side, square-ish around the watched one.
    const framed = layout.stations.slice(Math.max(0, here - FRAME_STATIONS), here + FRAME_STATIONS + 1);
    return { data, order, here, layout, others, framed };
  }, [line, station]);
}

export const RailMap = memo(function RailMap(props: RailMapProps) {
  const scene = useRailScene(props.line, props.station);
  return scene ? <RailMapDrawn {...props} scene={scene} /> : null;
});

function RailMapDrawn({ line, station, towards, departures, left = [], now, clock = now, height = 190, zoom = 1, still = false, scene }: RailMapProps & { scene: NonNullable<ReturnType<typeof useRailScene>> }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [width, setWidth] = useState(0);
  const { data, here, layout, framed } = scene;
  // The framed stations spread over the whole container (room on the right for their names).
  const view = fitView(framed, width, height, { minSpan: MIN_SPAN_M, zoom, pad: { left: 14, right: 72, top: 22, bottom: 14 } });
  const px = (p: XY): XY => viewPx(view, p);

  const trains = departures
    .filter((d) => !d.cancelled && d.time - now < HORIZON_S * 1000)
    .flatMap((d) => {
      const dir = trainDirection(line, here, d.destination);
      if (!dir) return [];
      let travel = dir;
      let away = (d.time - now) / 1000;
      // At the end of the line, a train leaving was arriving from the city a turnaround earlier: draw it coming in, not "not started".
      const arriving = atLineEnd(line, here, dir);
      if (arriving) {
        travel = (dir * -1) as 1 | -1;
        away = Math.max(0, away - TURNAROUND_S);
      }
      const at = trainPoint(layout, here, travel, away);
      if (!at) return [];
      // Heading: from where it was a moment ago to where it is (or on to where it's about to be).
      const before = trainPoint(layout, here, travel, away + HEADING_S);
      const after = trainPoint(layout, here, travel, Math.max(0, away - HEADING_S));
      const [ax, ay] = before && (before[0] !== at[0] || before[1] !== at[1]) ? [at[0] - before[0], at[1] - before[1]] : after ? [after[0] - at[0], after[1] - at[1]] : [0, 0];
      const length = Math.hypot(ax, ay);
      return [
        {
          id: `${d.tripId}-${d.time}`,
          at,
          heading: length > 0 ? ([ax / length, ay / length] as XY) : null,
          yours: !towards || servesJourney(line, station, d.destination, towards),
          // Until it gets here (at the end of the line, until it arrives, not until it leaves again).
          minutes: Math.max(0, Math.ceil((d.time - clock) / 60_000 - (arriving ? TURNAROUND_S / 60 : 0))),
        },
      ];
    });

  // Trains that have just left, a couple of stations on: placed by the time since they left, along the timetable's running times.
  const gone = left.flatMap((d) => {
    const dir = trainDirection(line, here, d.destination);
    if (!dir) return [];
    const since = (now - d.time) / 1000;
    const at = trainPointAfter(layout, here, dir, since, LEFT_STOPS);
    if (!at) return [];
    const earlier = trainPointAfter(layout, here, dir, Math.max(0, since - HEADING_S), LEFT_STOPS);
    const [ax, ay] = earlier ? [at[0] - earlier[0], at[1] - earlier[1]] : [0, 0];
    const length = Math.hypot(ax, ay);
    return [
      {
        id: `left-${d.destination}-${d.time}`,
        at,
        heading: length > 0 ? ([ax / length, ay / length] as XY) : null,
        yours: !towards || servesJourney(line, station, d.destination, towards),
        minutes: Math.max(1, Math.round((clock - d.time) / 60_000)),
      },
    ];
  });

  // Slide each train from where it was drawn to where it is now, so a tick or a fresh time moves it rather than jumping it.
  // The arrows glide too (as unit vectors, turned by sliding between them), so a heading change swings round rather than snapping.
  const all = [...trains, ...gone];
  const glided = useGlide(
    {
      ...Object.fromEntries(all.map((t) => [t.id, t.at])),
      ...Object.fromEntries(all.flatMap((t) => (t.heading ? [[`heading-${t.id}`, t.heading]] : []))),
    },
    !still,
  );
  const drawn = <T extends { id: string; at: XY; heading: XY | null }>(t: T) => {
    const turning = glided[`heading-${t.id}`];
    const length = turning ? Math.hypot(turning[0], turning[1]) : 0;
    // Opposite headings pass through nothing halfway; keep the target's then.
    const heading: XY | null = turning && length > 0.1 ? [turning[0] / length, turning[1] / length] : t.heading;
    return { ...t, at: px(glided[t.id] ?? t.at), heading };
  };
  const trainsDrawn = trains.map(drawn);
  const goneDrawn = gone.map(drawn);

  return (
    <View style={[styles.map, { height }]} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} pointerEvents="none">
      {width > 0 ? (
        <Svg width={width} height={height}>
          <RailMapBase scene={scene} width={width} height={height} {...view} />
          {goneDrawn.map((t) => (
            <G key={t.id} opacity={t.yours ? 0.6 : 0.3}>
              {t.heading ? <Polygon points={arrow(t.at, t.heading)} fill={colors.textMuted} stroke={colors.backgroundSolid} strokeWidth={1} /> : null}
              <Circle cx={t.at[0]} cy={t.at[1]} r={4} fill={colors.backgroundSolid} stroke={data.color} strokeWidth={1.5} strokeDasharray="2 2" />
              <SvgText x={t.at[0]} y={t.at[1] - 10} fontSize={9} fontFamily={fonts.medium} fill={colors.textMuted} textAnchor="middle">
                {`${t.minutes}m ago`}
              </SvgText>
            </G>
          ))}
          {trainsDrawn.map((t) => (
            <G key={t.id} opacity={t.yours ? 1 : 0.45}>
              <Circle cx={t.at[0]} cy={t.at[1]} r={9} fill={data.color} opacity={0.25} />
              {t.heading ? <Polygon points={arrow(t.at, t.heading)} fill={colors.text} stroke={colors.backgroundSolid} strokeWidth={1} /> : null}
              <Circle cx={t.at[0]} cy={t.at[1]} r={5} fill={data.color} stroke={colors.backgroundSolid} strokeWidth={1.5} />
              <SvgText x={t.at[0]} y={t.at[1] - 12} fontSize={10} fontFamily={fonts.heavy} fill={colors.text} textAnchor="middle">
                {t.minutes === 0 ? 'now' : `${t.minutes}m`}
              </SvgText>
            </G>
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

/** The map's still part - grid, every line, the watched line's stations - drawn again only when the framing changes, not every glide frame. */
const RailMapBase = memo(function RailMapBase({ scene, width, height, scale, cx, cy, ox, oy }: { scene: NonNullable<ReturnType<typeof useRailScene>>; width: number; height: number } & MapView) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { data, order, here, layout, others } = scene;
  const view: MapView = { scale, cx, cy, ox, oy };
  const px = (p: XY): XY => viewPx(view, p);
  const points = (track: XY[]) => track.map((p) => px(p).map((v) => v.toFixed(1)).join(',')).join(' ');
  // Grid lines through the view.
  const [west, north] = viewMetres(view, 0, 0);
  const [east, south] = viewMetres(view, width, height);
  const first = Math.ceil(Math.min(west, north) / GRID_M);
  const last = Math.floor(Math.max(east, south) / GRID_M);
  const grid = Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * GRID_M);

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
          {others.map((other) => (
            <Polyline key={other.name} points={points(other.track)} fill="none" stroke={other.color} strokeOpacity={0.3} strokeWidth={1.5} strokeLinejoin="round" />
          ))}
          <Polyline points={points(layout.track)} fill="none" stroke={data.color} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
          {layout.stations.map((s, i) => {
            const [x, y] = px(s);
            if (x < -20 || x > width + 20 || y < -20 || y > height + 20) return null;
            const watched = i === here;
            return (
              <G key={order[i]}>
                <Circle cx={x} cy={y} r={watched ? 6 : 3} fill={colors.backgroundSolid} stroke={watched ? colors.accent : data.color} strokeWidth={watched ? 2.5 : 1.5} />
                <SvgText
                  x={x + (watched ? 10 : 7)}
                  y={y + 3.5}
                  fontSize={watched ? 11 : 9}
                  fontFamily={watched ? fonts.bold : fonts.medium}
                  fill={watched ? colors.text : colors.textMuted}
                >
                  {stationLabel(order[i])}
                </SvgText>
              </G>
            );
          })}
    </>
  );
});

/** A small arrowhead just ahead of a train's dot, pointing the way it's going. */
function arrow([x, y]: XY, [dx, dy]: XY): string {
  const tip: XY = [x + dx * 14, y + dy * 14];
  const base: XY = [x + dx * 7, y + dy * 7];
  const side: XY = [-dy * 4.5, dx * 4.5];
  return [tip, [base[0] + side[0], base[1] + side[1]], [base[0] - side[0], base[1] - side[1]]].map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
}

const styles = createStyles({
  map: {
    borderRadius: 14,
    overflow: 'hidden',
  },
});
