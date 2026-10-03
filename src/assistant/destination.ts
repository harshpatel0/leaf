import type { Spot } from '@/root/widgets/traffic/api';
import { distanceM, type LatLon } from '@/root/widgets/traffic/geo';
import { resolveSuggestion, type Suggestion } from '@/root/widgets/traffic/places';

/**
 * Which place "traffic to…" means when a name fits several: the one closest to you (every McDonald's, Coles or IGA, a university with
 * more than one campus) - except Curtin, where "Curtin", "Curtin Uni" and "Curtin University" mean the Bentley campus unless another
 * campus or place is named.
 */

const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Curtin's main campus, in Bentley. */
const CURTIN_BENTLEY: Spot = { name: 'Curtin University', detail: 'Kent St, Bentley WA, Australia', lat: -32.0059, lon: 115.8941 };

/** Words that still mean the Bentley campus: "Curtin uni", "Curtin University Bentley campus", "Curtin Perth". */
const CURTIN_FILLER = new Set(['curtin', 'uni', 'university', 'the', 'campus', 'bentley', 'perth', 'main']);

/** The Bentley campus when the question is about Curtin without naming another campus or place ("Curtin Kalgoorlie", "Curtin Stadium"). */
export function curtinBentley(destination: string): Spot | null {
  const words = letters(destination).split(' ').filter(Boolean);
  return words.includes('curtin') && words.every((w) => CURTIN_FILLER.has(w)) ? CURTIN_BENTLEY : null;
}

/** Short names that search badly as typed. */
const ALIASES: Record<string, string> = { ecu: 'Edith Cowan University' };

/** What to search for: an abbreviation spelled out. */
export const searchTermFor = (destination: string) => ALIASES[letters(destination)] ?? destination;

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
