import * as Location from 'expo-location';

import type { Spot } from '@/root/widgets/traffic/api';
import { distanceM, type LatLon } from '@/root/widgets/traffic/geo';
import { curtinBentley, letters, resolveSuggestion, searchTermFor, suggestPlaces, type Suggestion } from '@/root/widgets/traffic/places';

/**
 * Which place "traffic to…" means when a name fits several - see `suggestPlaces`, which puts the right one first in every place search
 * (the Traffic card, GPS navigation, the command line). This is for callers that need ONE place to drive to, not a list: Google's
 * results have no coordinates until picked, so the few being compared are looked up here and the closest to you chosen.
 */

/**
 * Of the results for a search, the place to drive to. Results that go by the same name as the best match (all the McDonald's) are
 * the same place in different spots, and so are a university's campuses ("Edith Cowan University Mount Lawley"): the one closest to
 * `near` wins. Without a position, the best match as ranked. Google's results only get coordinates when picked, so those are
 * looked up for the few being compared.
 */
export async function closestMatch(found: Suggestion[], near: LatLon | null, googleKey: string | null, session: string): Promise<Spot | null> {
  const best = found[0];
  if (!best) return null;
  const bestName = letters(best.name);
  const campuses = bestName.includes('university');
  const same = found.filter((s) => {
    const name = letters(s.name);
    return name === bestName || (campuses && name.startsWith(bestName));
  });
  if (!near || same.length < 2) return resolveSuggestion(best, googleKey, session);
  const spots = (await Promise.all(same.slice(0, 5).map((s) => resolveSuggestion(s, googleKey, session).catch(() => null)))).filter((s): s is Spot => !!s);
  if (spots.length === 0) return null;
  return spots.reduce((nearest, s) => (distanceM(near, [s.lat, s.lon]) < distanceM(near, [nearest.lat, nearest.lon]) ? s : nearest));
}

/** Where you are, without asking for anything new: null unless Leaf already has location permission. */
export async function hereNow(): Promise<LatLon | null> {
  try {
    if (!(await Location.getForegroundPermissionsAsync()).granted) return null;
    const fix = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return fix ? [fix.coords.latitude, fix.coords.longitude] : null;
  } catch {
    return null;
  }
}

/**
 * Where "traffic to <name>" goes - for the assistant and Root's command line alike: Curtin's Bentley campus, else the closest of the
 * places by that name. `near` is where to measure from (a position the caller already has); without one, where you are now if known.
 */
export async function destinationSpot(name: string, googleKey: string | null, session: string, near?: LatLon | null): Promise<Spot | null> {
  const curtin = curtinBentley(name);
  if (curtin) return curtin;
  const from = near ?? (await hereNow());
  return closestMatch(await suggestPlaces(searchTermFor(name), from, googleKey, session), from, googleKey, session);
}
