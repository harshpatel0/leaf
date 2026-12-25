import type { LocationObject, LocationOptions } from 'expo-location';

import type { GpsFix } from '@/location/locationStore';

import { tell } from '../ui/link/link';

import { call } from './phone';

/** Where the phone is, which is where you are for Leaf's cards. A computer's own guess can be a suburb or two out. */
export const Accuracy = { Lowest: 1, Low: 2, Balanced: 3, High: 4, Highest: 5, BestForNavigation: 6 };
export const PermissionStatus = { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' };

const POLL_MS = 5000;

const asLocation = ({ lat, lon, speed, heading, accuracy, altitude, at }: GpsFix): LocationObject => ({
  coords: { latitude: lat, longitude: lon, speed, heading, accuracy, altitude, altitudeAccuracy: null },
  timestamp: at,
});

const fix = async (maxAgeMs: number | null, accuracyM: number | null) => {
  const found = await call<GpsFix | null>('location.fix', maxAgeMs, accuracyM);
  return found && asLocation(found);
};

export const getForegroundPermissionsAsync = () => call<{ granted: boolean; canAskAgain: boolean }>('location.permission');

export async function requestForegroundPermissionsAsync() {
  tell('Leaf doesn’t know where you are yet. Allow it on your phone, from the same card.');
  return getForegroundPermissionsAsync();
}

export const getLastKnownPositionAsync = ({ maxAge, requiredAccuracy }: { maxAge?: number; requiredAccuracy?: number } = {}) => fix(maxAge ?? null, requiredAccuracy ?? null);

export async function getCurrentPositionAsync(_options?: LocationOptions) {
  const found = await fix(60_000, null);
  if (!found) throw new Error('Your phone doesn’t know where it is');
  return found;
}

/** The phone follows itself for as long as it's asked, so its battery isn't spent on a card nobody is looking at. */
export async function watchPositionAsync(_options: LocationOptions, heard: (location: LocationObject) => void) {
  let last = 0;
  const look = async () => {
    if (document.visibilityState !== 'visible') return;
    const found = await fix(POLL_MS, null).catch(() => null);
    if (!found || found.timestamp <= last) return;
    last = found.timestamp;
    heard(found);
  };
  void look();
  const timer = setInterval(() => void look(), POLL_MS);
  return { remove: () => clearInterval(timer) };
}

export const reverseGeocodeAsync = ({ latitude, longitude }: { latitude: number; longitude: number }) => call<object[]>('location.name', latitude, longitude);
