/**
 * Open-Meteo: free, keyless, no account. Canopy never asks for location — the
 * user types a city once and only its coordinates are sent.
 */

export interface Place {
  name: string;
  /** Region / state, when known. */
  admin?: string;
  country?: string;
  latitude: number;
  longitude: number;
  /** IANA time zone, e.g. "Africa/Nairobi". */
  timezone?: string;
}

export interface Forecast {
  fetchedAt: number;
  /** Location's UTC offset, so hours read in the place's own time. */
  utcOffsetSeconds: number;
  current: { temp: number; code: number; isDay: boolean };
  /** Hourly from local midnight today, 7 days. Times are epoch seconds. */
  hourly: { time: number[]; temp: number[]; rain: number[]; wind: number[] };
  daily: { time: number[]; max: number[]; min: number[]; code: number[] };
}

export async function searchPlaces(query: string): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=${encodeURIComponent(q)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Geocoding failed (${res.status})`);
  const json = (await res.json()) as {
    results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number; timezone?: string }[];
  };
  return (json.results ?? []).map((r) => ({
    name: r.name,
    admin: r.admin1,
    country: r.country,
    latitude: r.latitude,
    longitude: r.longitude,
    timezone: r.timezone,
  }));
}

export async function fetchForecast(place: Place): Promise<Forecast> {
  const params = [
    `latitude=${place.latitude}`,
    `longitude=${place.longitude}`,
    'current=temperature_2m,weather_code,is_day',
    'hourly=temperature_2m,precipitation_probability,wind_speed_10m',
    'daily=weather_code,temperature_2m_max,temperature_2m_min',
    'timezone=auto',
    'timeformat=unixtime',
    'forecast_days=7',
  ].join('&');
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
  if (!res.ok) throw new Error(`Forecast failed (${res.status})`);
  const json = (await res.json()) as {
    utc_offset_seconds: number;
    current: { temperature_2m: number; weather_code: number; is_day: number };
    hourly: { time: number[]; temperature_2m: number[]; precipitation_probability: (number | null)[]; wind_speed_10m: number[] };
    daily: { time: number[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[] };
  };
  return {
    fetchedAt: Date.now(),
    utcOffsetSeconds: json.utc_offset_seconds,
    current: { temp: json.current.temperature_2m, code: json.current.weather_code, isDay: json.current.is_day === 1 },
    hourly: {
      time: json.hourly.time,
      temp: json.hourly.temperature_2m,
      rain: json.hourly.precipitation_probability.map((v) => v ?? 0),
      wind: json.hourly.wind_speed_10m,
    },
    daily: {
      time: json.daily.time,
      max: json.daily.temperature_2m_max,
      min: json.daily.temperature_2m_min,
      code: json.daily.weather_code,
    },
  };
}

/** Wall-clock hour/weekday at the place, from an epoch-seconds instant. */
export function placeDate(epochSeconds: number, utcOffsetSeconds: number): Date {
  // Shift into the place's zone and read with getUTC* only.
  return new Date((epochSeconds + utcOffsetSeconds) * 1000);
}
