import { useEffect } from 'react';

import { currentFix, hasLocationPermission, useLocationStore } from '@/location/locationStore';
import type { StopTimetable } from '@/native/transit';
import { stopPoint } from '@/root/widgets/commute/nearest';
import { usePollingStore } from '@/root/widgets/commute/pollingStore';
import type { CommuteStop } from '@/root/widgets/commute/store';
import { distanceM } from '@/root/widgets/traffic/geo';

/** A fix older than this says nothing about where you are now, so it doesn't gate anything (the stop is treated as near). */
const FIX_MAX_AGE_MS = 15 * 60_000;

/**
 * Whether Transperth should be asked about this stop: you're within walking distance of it. There's no point asking about
 * a station you can't reach, even if it's on the card. Unknown - no location allowed, no fix yet, or the stop's position
 * isn't known yet (a bus stop before its timetable extract loads) - counts as near, so nothing silently stops for want of a fix.
 */
export function isNearStop(stop: CommuteStop, buses: Record<string, StopTimetable | null>): boolean {
  const { nearOnly, radiusM } = usePollingStore.getState();
  if (!nearOnly) return true;
  const fix = useLocationStore.getState().fix;
  if (!fix || Date.now() - fix.at > FIX_MAX_AGE_MS) return true;
  const point = stopPoint(stop, buses);
  if (!point) return true;
  // A coarse fix can be off by its accuracy: give the benefit of the doubt.
  return distanceM([fix.lat, fix.lon], point) <= radiusM + Math.min(fix.accuracy ?? 0, 1000);
}

/** How far you are from a stop, metres; null when either isn't known. */
export function distanceToStop(stop: CommuteStop, buses: Record<string, StopTimetable | null>): number | null {
  const fix = useLocationStore.getState().fix;
  const point = stopPoint(stop, buses);
  return fix && point ? distanceM([fix.lat, fix.lon], point) : null;
}

/** Keeps the shared position about as fresh as walking needs, while `active` (only if location is already allowed - never asks). */
export function useKeepFixFresh(active: boolean, tick: number) {
  const nearOnly = usePollingStore((s) => s.nearOnly);
  useEffect(() => {
    if (!active || !nearOnly) return;
    void hasLocationPermission().then((ok) => (ok ? currentFix({ maxAgeMs: 2 * 60_000, accuracyM: 2000 }) : null));
  }, [active, nearOnly, tick]);
}
