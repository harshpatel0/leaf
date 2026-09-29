import { Image } from 'expo-image';
import { Plane } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useColors } from '@/hooks/useColors';

/**
 * Terrain only — Esri's World Shaded Relief: land relief and water, no roads,
 * labels or borders. Keyless; attribution is shown on the card.
 */
const TILE_URL = (z: number, x: number, y: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/${z}/${y}/${x}`;
export const MAP_ATTRIBUTION = 'Terrain © Esri';

const TILE = 256;
/** ~600 km per tile: wide enough that coastlines and ranges are usually in view. */
const ZOOM = 6;
/**
 * The map glides over the time the last fix took to arrive (the card's
 * update interval, longer if polling backed off), so it moves steadily.
 */
const MIN_GLIDE_MS = 1000;
const MAX_GLIDE_MS = 60_000;
/** The lucide plane points north-east; rotate from there to its heading. */
const ICON_HEADING = 45;

/** Web-Mercator world pixel for a lat / lon at ZOOM. */
function worldPixel(lat: number, lon: number): { x: number; y: number } {
  const n = TILE * 2 ** ZOOM;
  const latR = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * n,
  };
}

/**
 * A faint terrain map centred on the plane, filling whatever it's placed in.
 * Only mounted while the flight card is expanded, on screen and the map is
 * on — so no tiles are fetched otherwise. Tiles are cached, so each poll
 * only fetches when the plane crosses into new ground.
 */
export function FlightMap({ lat, lon, track, opacity = 0.2 }: { lat: number; lon: number; track: number | null; opacity?: number }) {
  const colors = useColors();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const target = useMemo(() => worldPixel(lat, lon), [lat, lon]);
  const cx = useSharedValue(target.x);
  const cy = useSharedValue(target.y);
  const lastFixAt = useRef(0);

  useEffect(() => {
    const now = Date.now();
    const gap = lastFixAt.current ? now - lastFixAt.current : MIN_GLIDE_MS;
    lastFixAt.current = now;
    // A big jump (a new flight, or the first fix) snaps; small steps glide.
    const far = Math.abs(cx.value - target.x) > TILE * 2 || Math.abs(cy.value - target.y) > TILE * 2;
    const glide = { duration: Math.min(MAX_GLIDE_MS, Math.max(MIN_GLIDE_MS, gap)), easing: Easing.linear };
    cx.value = far ? target.x : withTiming(target.x, glide);
    cy.value = far ? target.y : withTiming(target.y, glide);
  }, [target, cx, cy]);

  // Every tile the view could show, with a tile of margin so the glide never uncovers an edge.
  const tiles = useMemo(() => {
    if (size.width === 0) return [];
    const count = 2 ** ZOOM;
    const x0 = Math.floor((target.x - size.width / 2) / TILE) - 1;
    const x1 = Math.floor((target.x + size.width / 2) / TILE) + 1;
    const y0 = Math.max(0, Math.floor((target.y - size.height / 2) / TILE) - 1);
    const y1 = Math.min(count - 1, Math.floor((target.y + size.height / 2) / TILE) + 1);
    const list: { key: string; left: number; top: number; uri: string }[] = [];
    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        const wrapped = ((tx % count) + count) % count;
        list.push({ key: `${tx}:${ty}`, left: tx * TILE, top: ty * TILE, uri: TILE_URL(ZOOM, wrapped, ty) });
      }
    }
    return list;
  }, [target, size]);

  const layerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: size.width / 2 - cx.value }, { translateY: size.height / 2 - cy.value }],
  }));

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e: LayoutChangeEvent) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      <Animated.View style={[styles.layer, { opacity }, layerStyle]}>
        {tiles.map((tile) => (
          <Image
            key={tile.key}
            source={{ uri: tile.uri }}
            cachePolicy="memory-disk"
            transition={200}
            style={[styles.tile, { left: tile.left, top: tile.top }]}
          />
        ))}
      </Animated.View>
      {size.width > 0 ? (
        <View style={[styles.marker, { left: size.width / 2 - 11, top: size.height / 2 - 11 }]}>
          <Plane
            size={22}
            color={colors.accent}
            fill={colors.accent}
            style={{ transform: [{ rotate: `${(track ?? 90) - ICON_HEADING}deg` }] }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  tile: {
    position: 'absolute',
    width: TILE,
    height: TILE,
  },
  marker: {
    position: 'absolute',
    width: 22,
    height: 22,
    opacity: 0.55,
  },
});
