import * as Location from 'expo-location';

import type { Place } from '@/root/widgets/weather/api';

/** A fix this recent (and this rough - a few km is plenty for weather) is used instead of asking the GPS again. */
const LAST_FIX_MAX_AGE_MS = 10 * 60_000;
const LAST_FIX_ACCURACY_M = 3000;

/** Metres between two points on the earth. */
export function distanceMetres(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** A readable name for where a point is, from the phone's own geocoder; "My location" when it has none. */
async function nameOf(latitude: number, longitude: number): Promise<Pick<Place, 'name' | 'admin' | 'country'>> {
  try {
    const [found] = await Location.reverseGeocodeAsync({ latitude, longitude });
    const name = found?.city ?? found?.district ?? found?.subregion ?? found?.name;
    if (name) return { name, admin: found?.region ?? undefined, country: found?.country ?? undefined };
  } catch {
    // No geocoder on this phone - the coordinates are what the forecast needs anyway.
  }
  return { name: 'My location' };
}

/**
 * Where the phone is, as a weather place marked `here` (so the card keeps following it). With `ask`
 * (from a tap) it will ask for permission; without, it never prompts - a refresh in the background
 * must not pop a dialog. Throws an Error whose message is fit to show.
 */
export async function locateHere({ ask }: { ask: boolean }): Promise<Place> {
  let permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted && ask && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new Error('Location is off for Leaf - allow it in Android’s settings');

  const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_FIX_MAX_AGE_MS, requiredAccuracy: LAST_FIX_ACCURACY_M });
  let fix = last;
  if (!fix) {
    try {
      fix = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
    } catch {
      throw new Error('Couldn’t find where you are - is location switched on?');
    }
  }
  const { latitude, longitude } = fix.coords;
  return { ...(await nameOf(latitude, longitude)), latitude, longitude, here: true };
}
