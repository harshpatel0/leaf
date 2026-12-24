import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { create } from 'zustand';

/**
 * Where the phone is - the one place every card and the assistant read it from. Nothing else talks to expo-location
 * for a position: `currentFix` answers from what's already known (or makes one shared request), and `useLocationFollow`
 * keeps a single GPS watcher running for as many cards as want to follow.
 */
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

interface LocationState {
  fix: GpsFix | null;
  /** A readable name for where the fix is ("Claremont"). */
  place: string | null;
  setFix: (fix: GpsFix) => void;
  setPlace: (place: string | null) => void;
}

export const useLocationStore = create<LocationState>()((set) => ({
  fix: null,
  place: null,
  // An older fix (a last-known read landing after a live one) never replaces a newer one.
  setFix: (fix) => set((state) => (state.fix && state.fix.at > fix.at ? state : { fix })),
  setPlace: (place) => set({ place }),
}));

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

/** Whether Leaf may read the location right now. Never asks. */
export async function hasLocationPermission(): Promise<boolean> {
  try {
    return (await Location.getForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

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

let lookup: Promise<GpsFix | null> | null = null;

/**
 * Where the phone is, as fresh as `maxAgeMs` and as exact as `accuracyM` (metres) need - whatever is already known
 * answers it, else the phone's last known position, else one request for a position, shared by everyone who asks at
 * once. Never prompts for permission; null when it isn't allowed or no position can be had.
 */
export async function currentFix({ maxAgeMs = 2 * 60_000, accuracyM = Infinity }: { maxAgeMs?: number; accuracyM?: number } = {}): Promise<GpsFix | null> {
  const good = (fix: GpsFix | null) => !!fix && Date.now() - fix.at <= maxAgeMs && (fix.accuracy ?? 0) <= accuracyM;
  const known = useLocationStore.getState().fix;
  if (good(known)) return known;
  if (!(await hasLocationPermission())) return null;
  // Someone else's request may have asked for less than this one needs: then this makes its own.
  const shared = lookup ? await lookup : null;
  if (good(shared)) return shared;
  if (!lookup) {
    lookup = (async () => {
      try {
        const last = await Location.getLastKnownPositionAsync(
          Number.isFinite(maxAgeMs) ? { maxAge: maxAgeMs, ...(Number.isFinite(accuracyM) ? { requiredAccuracy: accuracyM } : {}) } : {},
        );
        const found = last ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        const fix = fixOf(found);
        useLocationStore.getState().setFix(fix);
        // The newest fix may be too rough where this one isn't.
        if (good(fix)) return fix;
      } catch {
        // No position to be had (location switched off, no signal): the caller gets whatever is known.
      }
      return useLocationStore.getState().fix;
    })().finally(() => {
      lookup = null;
    });
  }
  const found = await lookup;
  return good(found) ? found : null;
}

// ------------------------------------------------------------------ following

let followers = 0;
let watching: Location.LocationSubscription | null = null;
let starting = false;

async function startWatching(): Promise<void> {
  if (watching || starting) return;
  starting = true;
  try {
    const subscription = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 1500, distanceInterval: 0 }, (location) =>
      useLocationStore.getState().setFix(fixOf(location)),
    );
    // Everyone let go while it was starting up.
    if (followers === 0) subscription.remove();
    else watching = subscription;
  } finally {
    starting = false;
  }
}

/** Joins the one GPS watcher (started by the first, stopped when the last lets go). Returns how to let go. */
function follow(onError: () => void): () => void {
  followers++;
  startWatching().catch(onError);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    followers--;
    if (followers === 0) {
      watching?.remove();
      watching = null;
    }
  };
}

/**
 * Follows the phone while `active` (the card is on screen): a fix about every second and a half, from the one watcher
 * every follower shares. Never asks for permission by itself - `ask` is for a tap on the card's button (allow location,
 * or upgrade approximate to precise, or open Android's settings when it won't ask again) - and lets go the moment it
 * isn't active.
 */
export function useLocationFollow(active: boolean): { status: GpsStatus; ask: () => void } {
  const [status, setStatus] = useState<GpsStatus>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let release: (() => void) | null = null;
    let fallback: ReturnType<typeof setTimeout> | null = null;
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
      release = follow(() => {
        if (!cancelled) setStatus('denied');
      });
      // Something to draw straight away while the first real fix comes in.
      if (!useLocationStore.getState().fix) void currentFix({ maxAgeMs: Infinity });
      // Indoors the GPS can stay silent: after a few seconds without a fix, ask for a network position too.
      fallback = setTimeout(() => {
        if (!cancelled && !useLocationStore.getState().fix) void currentFix();
      }, 6000);
    })();
    return () => {
      cancelled = true;
      if (fallback) clearTimeout(fallback);
      release?.();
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
    useLocationStore.getState().setPlace(name ?? null);
  } catch {
    // No geocoder: the card just goes without a name.
  }
}
