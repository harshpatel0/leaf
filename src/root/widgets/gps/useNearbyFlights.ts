import { useEffect, useState } from 'react';

import { distanceKm, fetchNearbyAircraft, fetchRoute, RateLimitedError, type Route } from '@/root/widgets/flight/api';
import type { FlightPin } from '@/root/widgets/gps/GpsMap';
import { useLocationStore } from '@/location/locationStore';

/** How far around you flights are looked for (nautical miles), how many are drawn, and how often they're asked about. */
const RADIUS_NM = 30;
const MAX_FLIGHTS = 6;
const REFRESH_MS = 20_000;
const RATE_LIMITED_WAIT_MS = 90_000;

/** A callsign's route doesn't change: kept for the session (null: none found, not asked again). */
const routes = new Map<string, Route | null>();

const shortName = (city: string, iata: string) => (city && city.length <= 16 ? city : iata);

/**
 * Aircraft in the air near the GPS fix, each with where it's going and where from - while `enabled` (the card's
 * setting, and on screen). Asks about every 20 s; backs off if the tracker says slow down.
 */
export function useNearbyFlights(enabled: boolean): FlightPin[] {
  const [pins, setPins] = useState<FlightPin[]>([]);

  useEffect(() => {
    if (!enabled) {
      setPins([]);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const run = async () => {
      let wait = REFRESH_MS;
      try {
        const fix = useLocationStore.getState().fix;
        if (fix) {
          const near = (await fetchNearbyAircraft(fix.lat, fix.lon, RADIUS_NM))
            .map((ac) => ({ ac, km: distanceKm(fix.lat, fix.lon, ac.lat, ac.lon) }))
            .sort((a, b) => a.km - b.km)
            .slice(0, MAX_FLIGHTS);
          const found = await Promise.all(
            near.map(async ({ ac }): Promise<FlightPin> => {
              const code = ac.callsign ?? ac.registration ?? ac.hex.toUpperCase();
              let route: Route | null = null;
              if (ac.callsign) {
                if (routes.has(ac.callsign)) route = routes.get(ac.callsign) ?? null;
                else {
                  // Only a real answer is kept; one that failed is asked again next time round.
                  try {
                    route = await fetchRoute(ac.callsign);
                    routes.set(ac.callsign, route);
                  } catch {
                    route = null;
                  }
                }
              }
              return {
                id: ac.hex,
                lat: ac.lat,
                lon: ac.lon,
                track: ac.track,
                code,
                from: route ? shortName(route.origin.city, route.origin.iata) : null,
                to: route ? shortName(route.destination.city, route.destination.iata) : null,
              };
            }),
          );
          if (!cancelled) setPins(found);
        }
      } catch (e) {
        if (e instanceof RateLimitedError) wait = RATE_LIMITED_WAIT_MS;
      }
      if (!cancelled) timer = setTimeout(() => void run(), wait);
    };
    // A beat for the first GPS fix to arrive.
    timer = setTimeout(() => void run(), 1500);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [enabled]);

  return pins;
}
