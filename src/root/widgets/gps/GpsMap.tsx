import { Image } from 'expo-image';
import { Plane } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Polygon, Rect, Stop } from 'react-native-svg';

import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { toKmh, zoomForSpeed, type GpsFix } from '@/root/widgets/gps/gpsStore';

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
export function GpsMap({ fix, flights, style }: { fix: GpsFix | null; flights: FlightPin[]; style?: StyleProp<ViewStyle> }) {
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

  const layerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shiftX.value }, { translateY: shiftY.value }, { scale: scale.value }] }));

  const layout = useMemo(() => {
    if (!anchor || size.width === 0) return null;
    const zi = Math.max(3, Math.min(19, Math.round(anchor.zoom)));
    const tileSize = TILE * 2 ** (anchor.zoom - zi);
    const k = 2 ** anchor.zoom;
    const [wx, wy] = world(anchor.lat, anchor.lon);
    const px = wx * k;
    const py = wy * k;
    // Enough around the middle to cover the card while it's shifted and zoomed out a way.
    const reach = Math.max(size.width, size.height) * 1.5;
    const count = 2 ** zi;
    const tiles: { key: string; x: number; y: number; left: number; top: number }[] = [];
    for (let i = Math.floor((px - reach) / tileSize); i <= Math.floor((px + reach) / tileSize); i++) {
      for (let j = Math.max(0, Math.floor((py - reach) / tileSize)); j <= Math.min(count - 1, Math.floor((py + reach) / tileSize)); j++) {
        tiles.push({ key: `${i}:${j}`, x: ((i % count) + count) % count, y: j, left: i * tileSize - px + size.width / 2, top: j * tileSize - py + size.height / 2 });
      }
    }
    const place = (flightLat: number, flightLon: number): [number, number] => {
      const [fx, fy] = world(flightLat, flightLon);
      return [fx * k - px + size.width / 2, fy * k - py + size.height / 2];
    };
    return { zi, tileSize, tiles, place };
  }, [anchor, size]);

  const cx = size.width / 2;
  const cy = size.height / 2;
  const tileFilter = dark ? [...DARK_MAP] : [...LIGHT_MAP];

  return (
    <View style={[style, styles.clip]} pointerEvents="none" onLayout={(e: LayoutChangeEvent) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {layout ? (
        <Animated.View style={[StyleSheet.absoluteFill, layerStyle]}>
          <View style={[StyleSheet.absoluteFill, { opacity: dark ? 0.55 : 0.7, filter: tileFilter }]}>
            {layout.tiles.map((tile) => (
              <Image
                key={tile.key}
                source={tileSource(layout.zi, tile.x, tile.y)}
                cachePolicy="memory-disk"
                transition={250}
                style={[styles.tile, { left: tile.left, top: tile.top, width: layout.tileSize, height: layout.tileSize }]}
              />
            ))}
          </View>
          {flights.map((flight) => {
            const [x, y] = layout.place(flight.lat, flight.lon);
            return <FlightMarker key={flight.id} flight={flight} x={x} y={y} scale={scale} />;
          })}
        </Animated.View>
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
            {fix.heading !== null ? (
              <G transform={`rotate(${fix.heading} ${cx} ${cy})`}>
                <Polygon points={`${cx},${cy - 26} ${cx - 8},${cy - 10} ${cx + 8},${cy - 10}`} fill={colors.accent} opacity={0.9} />
              </G>
            ) : null}
            <Circle cx={cx} cy={cy} r={8} fill={colors.accent} stroke={colors.backgroundSolid} strokeWidth={3} />
          </G>
        ) : null}
      </Svg>
    </View>
  );

}

/** One flight on the map: a plane turned along its track, with where it's headed, where from, and its code. */
function FlightMarker({ flight, x, y, scale }: { flight: FlightPin; x: number; y: number; scale: SharedValue<number> }) {
  const colors = useColors();
  const fonts = useFontFamily();
  // The plane and its words keep their size however far the map is zoomed.
  const keepSize = useAnimatedStyle(() => ({ transform: [{ scale: 1 / scale.value }] }));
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
