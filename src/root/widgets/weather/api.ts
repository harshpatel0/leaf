/**
 * Open-Meteo: free, keyless, no account. Canopy never asks for location - the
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
  /** The phone's own location, not a city you typed: the card follows it as you move. */
  here?: boolean;
}

export interface Forecast {
  fetchedAt: number;
  /** Location's UTC offset, so hours read in the place's own time. */
  utcOffsetSeconds: number;
  current: { temp: number; code: number; isDay: boolean };
  /** Hourly from local midnight today, 7 days. Times are epoch seconds. */
  hourly: { time: number[]; temp: number[]; rain: number[]; wind: number[] };
  daily: {
    time: number[];
    max: number[];
    min: number[];
    code: number[];
    /** Sunrise / sunset (epoch seconds), the day's peak UV index and highest chance of rain (%). Missing in forecasts saved before these were added. */
    sunrise?: number[];
    sunset?: number[];
    uvMax?: number[];
    rainMax?: number[];
  };
  /** Air quality right now (US AQI); null when the air-quality service didn't answer. */
  air?: { aqi: number; pm25: number | null } | null;
}

const REGION_ABBREVIATIONS: Record<string, string> = {
  'western australia': 'WA',
  'new south wales': 'NSW',
  victoria: 'VIC',
  queensland: 'QLD',
  'south australia': 'SA',
  tasmania: 'TAS',
  'northern territory': 'NT',
  'australian capital territory': 'ACT',
};

/** "Western Australia" → "WA" (Australian states and territories); anything else as given. Applied when shown, so saved places follow too. */
export function shortRegion(region?: string): string | undefined {
  return region ? (REGION_ABBREVIATIONS[region.trim().toLowerCase()] ?? region) : region;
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
    'daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max',
    'timezone=auto',
    'timeformat=unixtime',
    'forecast_days=7',
  ].join('&');
  const [res, air] = await Promise.all([fetch(`https://api.open-meteo.com/v1/forecast?${params}`), fetchAir(place)]);
  if (!res.ok) throw new Error(`Forecast failed (${res.status})`);
  const json = (await res.json()) as {
    utc_offset_seconds: number;
    current: { temperature_2m: number; weather_code: number; is_day: number };
    hourly: { time: number[]; temperature_2m: number[]; precipitation_probability: (number | null)[]; wind_speed_10m: number[] };
    daily: {
      time: number[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      sunrise?: number[];
      sunset?: number[];
      uv_index_max?: (number | null)[];
      precipitation_probability_max?: (number | null)[];
    };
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
      sunrise: json.daily.sunrise,
      sunset: json.daily.sunset,
      uvMax: json.daily.uv_index_max?.map((v) => v ?? 0),
      rainMax: json.daily.precipitation_probability_max?.map((v) => v ?? 0),
    },
    air,
  };
}

/** Air quality here and now (Open-Meteo's air-quality service); null if it can't be had - the forecast doesn't depend on it. */
async function fetchAir(place: Place): Promise<Forecast['air']> {
  try {
    const res = await fetch(
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.latitude}&longitude=${place.longitude}&current=us_aqi,pm2_5&timezone=auto`,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { current?: { us_aqi?: number | null; pm2_5?: number | null } };
    const aqi = json.current?.us_aqi;
    return typeof aqi === 'number' ? { aqi, pm25: json.current?.pm2_5 ?? null } : null;
  } catch {
    return null;
  }
}

/** Wall-clock hour/weekday at the place, from an epoch-seconds instant. */
export function placeDate(epochSeconds: number, utcOffsetSeconds: number): Date {
  // Shift into the place's zone and read with getUTC* only.
  return new Date((epochSeconds + utcOffsetSeconds) * 1000);
}
