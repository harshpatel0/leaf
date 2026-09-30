/**
 * How long it takes to get to your stop, from Google Maps (Routes API) - 
 * with your own key. Used by the leave alert: leave by = departure − this −
 * a buffer. Transit mode counts any bus legs too.
 */

export type TravelMode = 'WALK' | 'TRANSIT' | 'DRIVE' | 'BICYCLE';

export const TRAVEL_MODES: { key: TravelMode; label: string }[] = [
  { key: 'WALK', label: 'Walk' },
  { key: 'TRANSIT', label: 'Transit' },
  { key: 'DRIVE', label: 'Drive' },
  { key: 'BICYCLE', label: 'Cycle' },
];

const ROUTES_URL = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const TIMEOUT_MS = 15_000;

/** Seconds from `from` to `to` (addresses or place names), leaving now. Throws with a readable message. */
export async function travelSeconds(apiKey: string, from: string, to: string, mode: TravelMode): Promise<number> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(ROUTES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'routes.duration',
      },
      body: JSON.stringify({
        origin: { address: from },
        destination: { address: to },
        travelMode: mode,
        ...(mode === 'TRANSIT' ? { departureTime: new Date().toISOString() } : {}),
      }),
      signal: controller.signal,
    });
    const body = (await response.json().catch(() => ({}))) as { routes?: { duration?: string }[]; error?: { message?: string } };
    if (!response.ok) throw new Error(body.error?.message ?? `Google Maps: HTTP ${response.status}`);
    const duration = body.routes?.[0]?.duration;
    const seconds = duration ? Number.parseInt(duration, 10) : NaN;
    if (!Number.isFinite(seconds)) throw new Error('Google Maps found no route');
    return seconds;
  } finally {
    clearTimeout(timer);
  }
}
