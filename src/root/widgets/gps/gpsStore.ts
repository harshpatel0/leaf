import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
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

/** `approximate`: allowed, but only roughly (Android's "Approximate" choice) - it follows you, coarsely, and can ask for precise. */
export type GpsStatus = 'checking' | 'needs' | 'denied' | 'approximate' | 'ready';

/** Granted - but is it precise? Android lets people allow "Approximate" only; every other platform answer counts as precise. */
const grantedStatus = (permission: Location.LocationPermissionResponse): GpsStatus => (permission.android?.accuracy === 'coarse' ? 'approximate' : 'ready');

/**
 * A tap on "Allow location" / "Allow precise location": asks Android (asking again after "Approximate" is its
 * upgrade to precise), or opens Android's settings when it has stopped asking. Resolves to where that leaves things.
 */
export async function askForLocation(): Promise<GpsStatus> {
  const current = await Location.getForegroundPermissionsAsync();
  const wantsMore = !current.granted || current.android?.accuracy === 'coarse';
  if (wantsMore && !current.canAskAgain) {
    void Linking.openSettings();
    return current.granted ? grantedStatus(current) : 'denied';
  }
  const permission = await Location.requestForegroundPermissionsAsync();
  return permission.granted ? grantedStatus(permission) : permission.canAskAgain ? 'needs' : 'denied';
}

/**
 * Follows the phone while `active` (the card is on screen): a fix about every second and a half. Never asks for
 * permission by itself - `ask` is for a tap on the card's button (allow location, or upgrade approximate to precise,
 * or open Android's settings when it won't ask again) - and stops listening the moment it isn't active.
 */
export function useGpsFollow(active: boolean): { status: GpsStatus; ask: () => void } {
  const [status, setStatus] = useState<GpsStatus>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;
    void (async () => {
      // Permission is read even while not listening, so the card never sits on "Finding you" for want of a check.
      let permission: Location.LocationPermissionResponse;
      try {
        permission = await Location.getForegroundPermissionsAsync();
      } catch {
        if (!cancelled) setStatus('needs');
        return;
      }
      if (cancelled) return;
      if (!permission.granted) {
        setStatus(permission.canAskAgain ? 'needs' : 'denied');
        return;
      }
      setStatus(grantedStatus(permission));
      if (!active) return;
      try {
        // Something to draw straight away while the first real fix comes in.
        const last = await Location.getLastKnownPositionAsync();
        if (last && !cancelled && !useGpsStore.getState().fix) useGpsStore.getState().setFix(fixOf(last));
        subscription = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 1500, distanceInterval: 0 },
          (location) => useGpsStore.getState().setFix(fixOf(location)),
        );
        if (cancelled) subscription.remove();
        // Indoors the GPS can stay silent: after a few seconds without a fix, ask for a network position too.
        if (!cancelled && !useGpsStore.getState().fix) {
          setTimeout(() => {
            if (cancelled || useGpsStore.getState().fix) return;
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
              .then((location) => {
                if (!cancelled && !useGpsStore.getState().fix) useGpsStore.getState().setFix(fixOf(location));
              })
              .catch(() => {});
          }, 6000);
        }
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
    void askForLocation().then((next) => {
      setStatus(next);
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
 * faster, but not far - about 17 at a walk, 15.9 at 30 km/h, 15.3 at 60, 14.7 at 100.
 */
export function zoomForSpeed(kmh: number): number {
  const z = 17.5 - 0.7 * Math.log2(1 + Math.max(0, kmh) / 8);
  return Math.max(14, Math.min(17.5, z));
}
