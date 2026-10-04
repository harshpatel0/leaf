import { Image } from 'expo-image';
import { Plane } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Polygon, Polyline, Rect, Stop } from 'react-native-svg';

import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import type { GpsFix } from '@/location/locationStore';
import { toKmh, zoomForSpeed } from '@/root/widgets/gps/gpsStore';
import { simplify, type LatLon, type Run } from '@/root/widgets/traffic/geo';

/** OpenStreetMap's own tiles: keyless, with the app named as its policy asks, kept on disk. Credited on the card. */
const tileSource = (z: number, x: number, y: number) => ({
  uri: `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  headers: { 'User-Agent': 'Leaf launcher (Android home screen; GPS card)' },
});
export const GPS_MAP_CREDIT = '© OpenStreetMap contributors';

/** OSM only comes light: greyed, and flipped dark on the dark themes (Android draws the filter). */
const DARK_MAP = [{ grayscale: 1 }, { invert: 1 }, { contrast: 0.85 }] as const;
const LIGHT_MAP = [{ grayscale: 1 }] as const;

const TILE = 256;
/** The map re-lays itself when the view has moved this far (as a share of the card), or zoomed this many levels. */
const RELAYOUT_SHARE = 0.33;
const RELAYOUT_ZOOM = 0.8;
/** Between fixes the map glides: position over about a fix's length, zoom a little slower. */
const GLIDE_MS = 1100;
const ZOOM_MS = 1600;

/** Web-Mercator position at zoom 0 (0 to 256). */
function world(lat: number, lon: number): [number, number] {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [((lon + 180) / 360) * TILE, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE];
}

/** A route to draw: its traffic-coloured stretches, where it ends, and any fixed cameras on it. */
export interface MapRoute {
  runs: Run[];
  end: LatLon;
  cameras: LatLon[];
}

/** Road colours by how bad the traffic is: clear is the accent. */
const TRAFFIC_COLORS = [null, '#F5C84C', '#F28C28', '#E5484D'] as const;

/** A flight to draw: where it is, which way, and the words beside it. */
export interface FlightPin {
  id: string;
  lat: number;
  lon: number;
  track: number | null;
  /** The flight code ("QF582"). */
  code: string;
  from: string | null;
  to: string | null;
}

/**
 * A map that follows you: OpenStreetMap tiles under a dark Leaf wash, you at the middle as an accent dot (with
 * a heading arrow when moving). Standing still it's zoomed right in; as you speed up it pulls out, easing to each
 * new zoom. It glides between fixes instead of jumping. Nearby flights, if switched on, sit on it as little
 * planes with where they're going, where from, and their code.
 */
export function GpsMap({ fix, flights, route = null, style }: { fix: GpsFix | null; flights: FlightPin[]; route?: MapRoute | null; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const theme = useUiStore((state) => state.theme);
  const dark = theme !== 'light' && theme !== 'sun';
  const [size, setSize] = useState({ width: 0, height: 0 });

  // Speed is smoothed (a GPS speed jitters) before it sets the zoom.
  const smoothKmh = useRef(0);
  // Where the tiles were laid out around (the anchor); the layer is then shifted and scaled to follow you from there.
  const [anchor, setAnchor] = useState<{ lat: number; lon: number; zoom: number } | null>(null);
  const shiftX = useSharedValue(0);
  const shiftY = useSharedValue(0);
  const scale = useSharedValue(1);
  // Heading up: the map turns about you so the way you're going is always up the card. The angle is kept unwrapped
  // (it can pass 360) so a turn goes the short way round; it holds its last heading while you're standing still.
  const turn = useSharedValue(0);
  const turnTarget = useRef(0);
  const heading = fix?.heading ?? null;
  useEffect(() => {
    if (heading === null) return;
    const delta = ((((-heading - turnTarget.current) % 360) + 540) % 360) - 180;
    if (Math.abs(delta) < 2) return;
    turnTarget.current += delta;
    turn.value = withTiming(turnTarget.current, { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [heading, turn]);

  const lat = fix?.lat;
  const lon = fix?.lon;
  const speed = fix?.speed ?? 0;
  const ready = size.width > 0 && lat !== undefined && lon !== undefined;

  useEffect(() => {
    if (!ready || lat === undefined || lon === undefined) return;
    smoothKmh.current = smoothKmh.current * 0.7 + toKmh(speed) * 0.3;
    const zoom = zoomForSpeed(smoothKmh.current);
    if (!anchor) {
      setAnchor({ lat, lon, zoom });
      return;
    }
    const k = 2 ** anchor.zoom;
    const [ax, ay] = world(anchor.lat, anchor.lon);
    const [cx, cy] = world(lat, lon);
    // How far you've moved from the anchor, in pixels at the anchor's zoom.
    const dx = (cx - ax) * k;
    const dy = (cy - ay) * k;
    if (Math.hypot(dx, dy) > Math.max(size.width, size.height) * RELAYOUT_SHARE || Math.abs(zoom - anchor.zoom) > RELAYOUT_ZOOM) {
      // Too far from where the tiles were laid out: lay them out afresh around you.
      shiftX.value = 0;
      shiftY.value = 0;
      scale.value = 1;
      setAnchor({ lat, lon, zoom });
      return;
    }
    const target = 2 ** (zoom - anchor.zoom);
    shiftX.value = withTiming(-dx * target, { duration: GLIDE_MS, easing: Easing.linear });
    shiftY.value = withTiming(-dy * target, { duration: GLIDE_MS, easing: Easing.linear });
    scale.value = withTiming(target, { duration: ZOOM_MS, easing: Easing.out(Easing.cubic) });
    // The anchor only changes when the tiles are laid out again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lon, speed, ready]);

  const turnStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  const layerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shiftX.value }, { translateY: shiftY.value }, { scale: scale.value }] }));

  const layout = useMemo(() => {
    if (!anchor || size.width === 0) return null;
    const zi = Math.max(3, Math.min(19, Math.round(anchor.zoom)));
    const k = 2 ** anchor.zoom;
    const [wx, wy] = world(anchor.lat, anchor.lon);
    const px = wx * k;
    const py = wy * k;
    // Enough around the middle to cover the card while it's shifted and zoomed out a way (and a little spare).
    const reach = Math.max(size.width, size.height) * 1.7;
    // The tiles at one zoom level over `reach` around you.
    const cover = (level: number, room: number) => {
      const tileSize = TILE * 2 ** (anchor.zoom - level);
      const count = 2 ** level;
      const out: { key: string; x: number; y: number; left: number; top: number }[] = [];
      for (let i = Math.floor((px - room) / tileSize); i <= Math.floor((px + room) / tileSize); i++) {
        for (let j = Math.max(0, Math.floor((py - room) / tileSize)); j <= Math.min(count - 1, Math.floor((py + room) / tileSize)); j++) {
          out.push({ key: `${level}:${i}:${j}`, x: ((i % count) + count) % count, y: j, left: i * tileSize - px + size.width / 2, top: j * tileSize - py + size.height / 2 });
        }
      }
      return { level, tileSize, tiles: out };
    };
    const main = cover(zi, reach);
    // Underneath, a coarser map (a sixteenth of the tiles, so it's there almost at once): while the sharp tiles of a new
    // zoom level or a new spot are still arriving, you see this, blurry, rather than gaps.
    const under = cover(Math.max(3, zi - 2), reach * 1.4);
    const tileSize = main.tileSize;
    const tiles = main.tiles;
    const place = (flightLat: number, flightLon: number): [number, number] => {
      const [fx, fy] = world(flightLat, flightLon);
      return [fx * k - px + size.width / 2, fy * k - py + size.height / 2];
    };
    return { zi, tileSize, tiles, under, place };
  }, [anchor, size]);

  // The route thinned once (a long drive has thousands of points), then laid on the tiles wherever they're laid out.
  const thinned = useMemo(() => (route ? route.runs.map((run) => ({ level: run.level, pts: simplify(run.pts, 0.00002) })) : null), [route]);
  const drawn = useMemo(() => {
    if (!layout || !thinned || !route) return null;
    const line = (pts: LatLon[]) => pts.map((p) => layout.place(p[0], p[1]).map((v) => v.toFixed(1)).join(',')).join(' ');
    return { runs: thinned.map((run) => ({ level: run.level, points: line(run.pts) })), end: layout.place(route.end[0], route.end[1]), cameras: route.cameras.map((c) => layout.place(c[0], c[1])) };
  }, [layout, thinned, route]);

  const cx = size.width / 2;
  const cy = size.height / 2;
  const tileFilter = dark ? [...DARK_MAP] : [...LIGHT_MAP];

  return (
    <View style={[style, styles.clip]} pointerEvents="none" onLayout={(e: LayoutChangeEvent) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {layout ? (
        <>
          {/*
            The map itself. Android draws a box with a colour filter or opacity only inside its own bounds, so this box is the card's
            size and never moves or scales; the tiles are turned, shifted and zoomed INSIDE it. (Filtering the layer that was being
            scaled shrank the box with it when zooming out, leaving empty bars around the map.)
          */}
          <View style={[StyleSheet.absoluteFill, { opacity: dark ? 0.55 : 0.7, filter: tileFilter }]}>
            <Animated.View style={[StyleSheet.absoluteFill, turnStyle]}>
              <Animated.View style={[StyleSheet.absoluteFill, layerStyle]}>
                {layout.under.tiles.map((tile) => (
                  <Image
                    key={tile.key}
                    source={tileSource(layout.under.level, tile.x, tile.y)}
                    cachePolicy="memory-disk"
                    style={[styles.tile, { left: tile.left, top: tile.top, width: layout.under.tileSize, height: layout.under.tileSize }]}
                  />
                ))}
                {layout.tiles.map((tile) => (
                  <Image
                    key={tile.key}
                    source={tileSource(layout.zi, tile.x, tile.y)}
                    cachePolicy="memory-disk"
                    transition={250}
                    style={[styles.tile, { left: tile.left, top: tile.top, width: layout.tileSize, height: layout.tileSize }]}
                  />
                ))}
              </Animated.View>
            </Animated.View>
          </View>
          {/* The route, cameras and flights ride the same turn and zoom, unfiltered. */}
          <Animated.View style={[StyleSheet.absoluteFill, turnStyle]}>
            <Animated.View style={[StyleSheet.absoluteFill, layerStyle]}>
            {drawn ? (
              <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill}>
                {drawn.runs.map((run, i) => (
                  <Polyline key={`c${i}`} points={run.points} fill="none" stroke={colors.backgroundSolid} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
                ))}
                {drawn.runs.map((run, i) => (
                  <Polyline key={i} points={run.points} fill="none" stroke={TRAFFIC_COLORS[run.level] ?? colors.accent} strokeWidth={5.5} strokeLinejoin="round" strokeLinecap="round" />
                ))}
                {drawn.cameras.map(([x, y], i) => (
                  <Circle key={`cam${i}`} cx={x} cy={y} r={5} fill={colors.danger} stroke={colors.backgroundSolid} strokeWidth={2} />
                ))}
                <Circle cx={drawn.end[0]} cy={drawn.end[1]} r={7} fill={colors.backgroundSolid} stroke={colors.accent} strokeWidth={3} />
              </Svg>
            ) : null}
            {flights.map((flight) => {
              const [x, y] = layout.place(flight.lat, flight.lon);
              return <FlightMarker key={flight.id} flight={flight} x={x} y={y} scale={scale} turn={turn} />;
            })}
            </Animated.View>
          </Animated.View>
        </>
      ) : null}

      {/* A Leaf wash: the map dims toward the card's own colour at the top and bottom, where the title and the pill sit. */}
      <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="gpsWash" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.backgroundSolid} stopOpacity={0.62} />
            <Stop offset="0.3" stopColor={colors.backgroundSolid} stopOpacity={0.05} />
            <Stop offset="0.65" stopColor={colors.backgroundSolid} stopOpacity={0.05} />
            <Stop offset="1" stopColor={colors.backgroundSolid} stopOpacity={0.7} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={size.width} height={size.height} fill="url(#gpsWash)" />
        {fix ? (
          <G>
            <Circle cx={cx} cy={cy} r={19} fill={colors.accent} opacity={0.2} />
            {/* The map turns to your heading, so the arrow always points up. */}
            {fix.heading !== null ? <Polygon points={`${cx},${cy - 26} ${cx - 8},${cy - 10} ${cx + 8},${cy - 10}`} fill={colors.accent} opacity={0.9} /> : null}
            <Circle cx={cx} cy={cy} r={8} fill={colors.accent} stroke={colors.backgroundSolid} strokeWidth={3} />
          </G>
        ) : null}
      </Svg>
    </View>
  );

}

/** One flight on the map: a plane turned along its track, with where it's headed, where from, and its code. */
function FlightMarker({ flight, x, y, scale, turn }: { flight: FlightPin; x: number; y: number; scale: SharedValue<number>; turn: SharedValue<number> }) {
  const colors = useColors();
  const fonts = useFontFamily();
  // The plane and its words keep their size however far the map is zoomed
  // ...and stays upright however the map is turned.
  const keepSize = useAnimatedStyle(() => ({ transform: [{ scale: 1 / scale.value }, { rotate: `${-turn.value}deg` }] }));
  return (
    <Animated.View style={[styles.flight, { left: x - 12, top: y - 12 }, keepSize]}>
      <View style={[styles.plane, { backgroundColor: colors.backgroundSolid, borderColor: colors.accent }]}>
        {/* The glyph points up and to the right: turned so it points along its track. */}
        <View style={{ transform: [{ rotate: `${(flight.track ?? 45) - 45}deg` }] }}>
          <Plane size={14} color={colors.accent} />
        </View>
      </View>
      <View style={[styles.flightLabel, { backgroundColor: colors.backgroundSolid + 'D9' }]}>
        <Text style={[styles.flightTo, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
          {flight.to ? `→ ${flight.to}` : flight.code}
        </Text>
        <Text style={[styles.flightFrom, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {[flight.from ? `from ${flight.from}` : null, flight.to ? flight.code : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
  tile: {
    position: 'absolute',
  },
  flight: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  plane: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flightLabel: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 9,
    maxWidth: 150,
  },
  flightTo: {
    fontSize: 11,
  },
  flightFrom: {
    fontSize: 9.5,
  },
});
