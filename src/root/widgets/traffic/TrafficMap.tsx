import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Polyline } from 'react-native-svg';

import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { flowTileUrl } from '@/root/widgets/traffic/api';
import type { LatLon, Level, Run } from '@/root/widgets/traffic/geo';

/**
 * OpenStreetMap's own tiles: keyless, but its tile policy asks apps to say
 * who they are, and to cache (tiles are kept on disk). Credited on the card.
 */
const baseTile = (z: number, x: number, y: number) => ({
  uri: `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  headers: { 'User-Agent': 'Leaf launcher (Android home screen; traffic card)' },
});
export const MAP_CREDIT = '© OpenStreetMap contributors';

/**
 * OSM only comes light: greyed so the traffic colours stand out, and for the
 * dark themes flipped to a dark map (Android draws the filter).
 */
const DARK_MAP = [{ grayscale: 1 }, { invert: 1 }, { contrast: 0.85 }] as const;
const LIGHT_MAP = [{ grayscale: 1 }] as const;

const TILE = 256;
const MIN_ZOOM = 3;
const MAX_ZOOM = 16;

/** Traffic colours: free-flowing in the accent, then amber, orange, red. */
export function levelColor(level: Level, accent: string): string {
  return [accent, '#E8C547', '#F08A3C', '#E5484D'][level];
}

export interface MapMarker {
  at: LatLon;
  kind: 'from' | 'to' | 'here';
}

/** Web-Mercator position at zoom 0, 0–256. */
function world([lat, lon]: LatLon): [number, number] {
  const latR = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return [((lon + 180) / 360) * TILE, ((1 - Math.log(Math.tan(latR) + 1 / Math.cos(latR)) / Math.PI) / 2) * TILE];
}

/**
 * A still map framing `fit` (the route, or a box around you): OpenStreetMap
 * tiles, TomTom's live traffic layer when there's a key, then the route or
 * incidents in traffic colours and the ends / you as dots. Only mounted while
 * the card is open and on screen, so tiles are only fetched then (and cached).
 */
export function TrafficMap({
  fit,
  runs,
  ghosts = [],
  markers,
  flowKey,
  tileOpacity = 1,
  lineOpacity = 1,
  style,
}: {
  fit: LatLon[];
  runs: Run[];
  /** Other routes, drawn faint underneath. */
  ghosts?: LatLon[][];
  markers: MapMarker[];
  /** TomTom key: draws its live traffic layer over the map. */
  flowKey?: string | null;
  tileOpacity?: number;
  lineOpacity?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const theme = useUiStore((state) => state.theme);
  const dark = theme !== 'light' && theme !== 'sun';
  const [size, setSize] = useState({ width: 0, height: 0 });

  const view = useMemo(() => {
    if (size.width === 0 || fit.length === 0) return null;
    const ws = fit.map(world);
    const xs = ws.map((p) => p[0]);
    const ys = ws.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = 28;
    const fitX = (size.width - 2 * pad) / Math.max(x1 - x0, 1e-9);
    const fitY = (size.height - 2 * pad) / Math.max(y1 - y0, 1e-9);
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.log2(Math.min(fitX, fitY))));
    const z = Math.floor(zoom);
    const scale = 2 ** zoom;
    const center: [number, number] = [((x0 + x1) / 2) * scale, ((y0 + y1) / 2) * scale];
    const project = (p: LatLon): [number, number] => {
      const [x, y] = world(p);
      return [x * scale - center[0] + size.width / 2, y * scale - center[1] + size.height / 2];
    };
    // Tiles at the whole zoom below, stretched a little to the exact one.
    const tileSize = TILE * 2 ** (zoom - z);
    const count = 2 ** z;
    const left = center[0] - size.width / 2;
    const top = center[1] - size.height / 2;
    const tiles: { key: string; x: number; y: number; left: number; top: number }[] = [];
    for (let tx = Math.floor(left / tileSize); tx <= Math.floor((left + size.width) / tileSize); tx++) {
      for (let ty = Math.max(0, Math.floor(top / tileSize)); ty <= Math.min(count - 1, Math.floor((top + size.height) / tileSize)); ty++) {
        tiles.push({ key: `${tx}:${ty}`, x: ((tx % count) + count) % count, y: ty, left: tx * tileSize - left, top: ty * tileSize - top });
      }
    }
    return { z, tiles, tileSize, project };
  }, [fit, size]);

  const pts = (line: LatLon[]) => (view ? line.map((p) => view.project(p).map((v) => v.toFixed(1)).join(',')).join(' ') : '');

  return (
    <View
      style={style}
      pointerEvents="none"
      onLayout={(e: LayoutChangeEvent) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
    >
      {view ? (
        <>
          <View style={[StyleSheet.absoluteFill, { opacity: tileOpacity }]}>
            <View style={[StyleSheet.absoluteFill, { filter: dark ? [...DARK_MAP] : [...LIGHT_MAP] }]}>
              {view.tiles.map((tile) => (
                <Image
                  key={tile.key}
                  source={baseTile(view.z, tile.x, tile.y)}
                  cachePolicy="memory-disk"
                  transition={200}
                  style={[styles.tile, { left: tile.left, top: tile.top, width: view.tileSize, height: view.tileSize }]}
                />
              ))}
            </View>
            {flowKey
              ? view.tiles.map((tile) => (
                  <Image
                    key={`flow${tile.key}`}
                    source={{ uri: flowTileUrl(flowKey, dark, view.z, tile.x, tile.y) }}
                    // Traffic changes: kept for the session, fetched fresh next time.
                    cachePolicy="memory"
                    transition={200}
                    style={[styles.tile, { left: tile.left, top: tile.top, width: view.tileSize, height: view.tileSize }]}
                  />
                ))
              : null}
          </View>
          <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill}>
            <G opacity={lineOpacity}>
              {ghosts.map((line, i) => (
                <Polyline key={`g${i}`} points={pts(line)} fill="none" stroke={colors.textMuted} strokeOpacity={0.6} strokeWidth={3} strokeDasharray="1 6" strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {/* A dark casing under the whole line so it reads on any tile. */}
              {runs.map((run, i) => (
                <Polyline key={`c${i}`} points={pts(run.pts)} fill="none" stroke={colors.backgroundSolid} strokeOpacity={0.55} strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {runs.map((run, i) => (
                <Polyline key={i} points={pts(run.pts)} fill="none" stroke={levelColor(run.level, colors.accent)} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {markers.map((m, i) => {
                const [x, y] = view.project(m.at);
                if (m.kind === 'here') {
                  return (
                    <G key={i}>
                      <Circle cx={x} cy={y} r={13} fill={colors.accent} opacity={0.22} />
                      <Circle cx={x} cy={y} r={6} fill={colors.accent} stroke={colors.backgroundSolid} strokeWidth={2} />
                    </G>
                  );
                }
                return m.kind === 'from' ? (
                  <Circle key={i} cx={x} cy={y} r={6} fill={colors.backgroundSolid} stroke={colors.text} strokeWidth={2.5} />
                ) : (
                  <Circle key={i} cx={x} cy={y} r={7} fill={colors.accent} stroke={colors.backgroundSolid} strokeWidth={2.5} />
                );
              })}
            </G>
          </Svg>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    position: 'absolute',
  },
});
