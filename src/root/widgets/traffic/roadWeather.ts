/**
 * Weather on the road: Open-Meteo (keyless) at a few places along the route - 
 * or just where you are - now and over the next hours, boiled down to what
 * matters for driving (rain, fog, wind, ice) and when it changes.
 */

import { tagged } from '@/data/requestLog';
import type { LatLon } from '@/root/widgets/traffic/geo';
import { withTimeout } from '@/utils/withTimeout';

const TIMEOUT_MS = 15_000;

interface WeatherSpot {
  label: string;
  at: LatLon;
  now: { temp: number; code: number; isDay: boolean };
  /** By the hour from this hour. Times are epoch ms. */
  hours: { time: number; code: number; rain: number; visibility: number; gust: number; temp: number }[];
}

export interface RoadWeather {
  fetchedAt: number;
  spots: WeatherSpot[];
}

/** 0 fine, 1 take care, 2 slows you down, 3 dangerous. */
interface Condition {
  severity: 0 | 1 | 2 | 3;
  label: string;
}

export async function fetchRoadWeather(places: { label: string; at: LatLon }[], hours: number): Promise<RoadWeather> {
  const params = [
    `latitude=${places.map((p) => p.at[0].toFixed(4)).join(',')}`,
    `longitude=${places.map((p) => p.at[1].toFixed(4)).join(',')}`,
    'current=temperature_2m,weather_code,is_day',
    'hourly=weather_code,precipitation_probability,visibility,wind_gusts_10m,temperature_2m',
    `forecast_hours=${hours}`,
    'timezone=auto',
    'timeformat=unixtime',
  ].join('&');
  type One = {
    current: { temperature_2m: number; weather_code: number; is_day: number };
    hourly: { time: number[]; weather_code: number[]; precipitation_probability: (number | null)[]; visibility: (number | null)[]; wind_gusts_10m: (number | null)[]; temperature_2m: number[] };
  };
  const json = await withTimeout(TIMEOUT_MS, async (signal) => {
    // The Traffic card's own, whatever happens to a Weather card.
    const response = await tagged({ card: 'traffic', service: 'Open-Meteo', purpose: 'Road weather', invocation: 'polled' }, () => fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal }));
    if (!response.ok) throw new Error(`Weather: HTTP ${response.status}`);
    return (await response.json()) as One | One[];
  });
  // One place comes back as an object, several as a list.
  const list = Array.isArray(json) ? json : [json];
  return {
    fetchedAt: Date.now(),
    spots: list.map((one, i) => ({
      label: places[i].label,
      at: places[i].at,
      now: { temp: one.current.temperature_2m, code: one.current.weather_code, isDay: one.current.is_day === 1 },
      hours: one.hourly.time.map((t, h) => ({
        time: t * 1000,
        code: one.hourly.weather_code[h],
        rain: one.hourly.precipitation_probability[h] ?? 0,
        visibility: one.hourly.visibility[h] ?? 99_999,
        gust: one.hourly.wind_gusts_10m[h] ?? 0,
        temp: one.hourly.temperature_2m[h],
      })),
    })),
  };
}

/** What a WMO code (plus visibility, gusts, temperature) means for the road. */
function roadCondition(code: number, visibility = 99_999, gust = 0, temp = 10): Condition {
  if (code >= 95) return { severity: 3, label: 'Thunderstorms' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { severity: 3, label: 'Snow' };
  if (code === 56 || code === 57 || code === 66 || code === 67) return { severity: 3, label: 'Freezing rain' };
  if (code === 45 || code === 48 || visibility < 1000) return { severity: 2, label: 'Fog' };
  if (code === 65 || code === 82) return { severity: 2, label: 'Heavy rain' };
  if (code === 61 || code === 63 || code === 80 || code === 81) return { severity: 2, label: 'Rain' };
  if (gust >= 60) return { severity: 2, label: 'Strong winds' };
  if (code >= 51 && code <= 55) return { severity: 1, label: 'Drizzle' };
  if (temp <= 1) return { severity: 1, label: 'Icy' };
  if (gust >= 45) return { severity: 1, label: 'Gusty' };
  return { severity: 0, label: 'Dry' };
}

const hourCondition = (h: WeatherSpot['hours'][number]) => roadCondition(h.code, h.visibility, h.gust, h.temp);

export function spotNow(spot: WeatherSpot): Condition {
  const first = spot.hours[0];
  return roadCondition(spot.now.code, first?.visibility, first?.gust, spot.now.temp);
}

/** A change coming up at one place: "Rain from 17:00 near Midland" / "Clearing by 18:00". */
export interface Change {
  label: string;
  time: number;
  condition: Condition;
  /** Getting better rather than worse. */
  clearing: boolean;
}

/** The first change in road conditions at each place, soonest first - one per kind of weather. */
export function changesAhead(weather: RoadWeather, now: number): Change[] {
  const changes: Change[] = [];
  for (const spot of weather.spots) {
    const current = spotNow(spot);
    const next = spot.hours.find((h) => h.time > now && hourCondition(h).label !== current.label);
    if (!next) continue;
    const condition = hourCondition(next);
    // Drizzle ↔ dry and small shifts aren't worth a line.
    if (Math.max(condition.severity, current.severity) < 1) continue;
    changes.push({ label: spot.label, time: next.time, condition: condition.severity < current.severity ? current : condition, clearing: condition.severity < current.severity });
  }
  const seen = new Set<string>();
  return changes
    .sort((a, b) => a.time - b.time)
    .filter((c) => {
      const k = `${c.condition.label}:${c.clearing}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

/** The worst weather on the road right now, and where. */
export function worstNow(weather: RoadWeather): { spot: WeatherSpot; condition: Condition } | null {
  let worst: { spot: WeatherSpot; condition: Condition } | null = null;
  for (const spot of weather.spots) {
    const condition = spotNow(spot);
    if (!worst || condition.severity > worst.condition.severity) worst = { spot, condition };
  }
  return worst;
}
