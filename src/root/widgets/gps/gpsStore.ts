import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { create } from 'zustand';

/** Where the phone is and how it's moving - the GPS card's one source, shared with its summary line. */
export interface GpsFix {
  lat: number;
  lon: number;
  /** Metres per second, never negative. */
  speed: number;
  /** Degrees clockwise from north; null when not moving (the GPS has no heading to give). */
  heading: number | null;
  accuracy: number | null;
  altitude: number | null;
  at: number;
}

interface GpsState {
  fix: GpsFix | null;
  /** A readable name for where the fix is ("Claremont"). */
  place: string | null;
  setFix: (fix: GpsFix) => void;
  setPlace: (place: string | null) => void;
}

export const useGpsStore = create<GpsState>()((set) => ({
  fix: null,
  place: null,
  setFix: (fix) => set({ fix }),
  setPlace: (place) => set({ place }),
}));

export const toKmh = (metresPerSecond: number) => metresPerSecond * 3.6;

function fixOf(location: Location.LocationObject): GpsFix {
  const { latitude, longitude, speed, heading, accuracy, altitude } = location.coords;
  const moving = typeof speed === 'number' && speed > 0.8;
  return {
    lat: latitude,
    lon: longitude,
    speed: typeof speed === 'number' && speed > 0 ? speed : 0,
    heading: moving && typeof heading === 'number' && heading >= 0 ? heading : null,
    accuracy: typeof accuracy === 'number' ? accuracy : null,
    altitude: typeof altitude === 'number' ? altitude : null,
    at: location.timestamp,
  };
}

export type GpsStatus = 'checking' | 'needs' | 'denied' | 'ready';

/**
 * Follows the phone while `active` (the card is on screen): a fix about every second and a half. Never asks for
 * permission by itself - `ask` is for a tap on the card's button - and stops listening the moment it isn't active.
 */
export function useGpsFollow(active: boolean): { status: GpsStatus; ask: () => void } {
  const [status, setStatus] = useState<GpsStatus>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;
    void (async () => {
      const permission = await Location.getForegroundPermissionsAsync();
      if (cancelled) return;
      if (!permission.granted) {
        setStatus(permission.canAskAgain ? 'needs' : 'denied');
        return;
      }
      setStatus('ready');
      try {
        // Something to draw straight away while the first real fix comes in.
        const last = await Location.getLastKnownPositionAsync();
        if (last && !cancelled && !useGpsStore.getState().fix) useGpsStore.getState().setFix(fixOf(last));
        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 1500, distanceInterval: 0 },
          (location) => useGpsStore.getState().setFix(fixOf(location)),
        );
        if (cancelled) subscription.remove();
      } catch {
        if (!cancelled) setStatus('denied');
      }
    })();
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [active, attempt]);

  const ask = () => {
    void Location.requestForegroundPermissionsAsync().then((permission) => {
      setStatus(permission.granted ? 'ready' : 'denied');
      setAttempt((n) => n + 1);
    });
  };
  return { status, ask };
}

/** The name of where you are, asked of the phone's geocoder when you've moved a few hundred metres (or a couple of minutes passed). */
let lastNamed: { lat: number; lon: number; at: number } | null = null;
export async function refreshPlaceName(fix: GpsFix): Promise<void> {
  const moved = lastNamed ? Math.hypot((fix.lat - lastNamed.lat) * 111_000, (fix.lon - lastNamed.lon) * 94_000) : Infinity;
  if (lastNamed && moved < 300 && fix.at - lastNamed.at < 180_000) return;
  lastNamed = { lat: fix.lat, lon: fix.lon, at: fix.at };
  try {
    const [found] = await Location.reverseGeocodeAsync({ latitude: fix.lat, longitude: fix.lon });
    const name = found?.street ? [found.street, found.district ?? found.city].filter(Boolean).join(', ') : (found?.district ?? found?.city ?? found?.name);
    useGpsStore.getState().setPlace(name ?? null);
  } catch {
    // No geocoder: the card just goes without a name.
  }
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compassPoint = (degrees: number) => POINTS[Math.round(degrees / 45) % 8];

/**
 * How far in the map sits for a speed (km/h): close when standing still or walking, pulling out as you go
 * faster - about 16.7 at a walk, 15 at 30 km/h, 14 at 60, 13.4 at 100.
 */
export function zoomForSpeed(kmh: number): number {
  const z = 17.5 - 1.15 * Math.log2(1 + Math.max(0, kmh) / 8);
  return Math.max(12.8, Math.min(17.5, z));
}
