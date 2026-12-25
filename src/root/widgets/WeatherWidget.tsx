import { CloudRain, CloudSun, LocateFixed, Search, Sun, Sunrise, Sunset, Wind } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { fetchForecast, placeDate, searchPlaces, shortRegion, type Forecast, type Place } from '@/root/widgets/weather/api';
import { describeWeather } from '@/root/widgets/weather/codes';
import { distanceMetres, locateHere } from '@/root/widgets/weather/location';
import { MoonIcon } from '@/root/widgets/weather/MoonIcon';
import { moonPhase } from '@/root/widgets/weather/moon';
import { TempChart } from '@/root/widgets/weather/TempChart';
import { Surface } from '@/ui/Surface';
import { pad } from '@/utils/formatTime';
import { GAP } from '@/utils/gap';

interface WeatherData {
  place?: Place;
  forecast?: Forecast;
  /** Chart shows the week's highs instead of today + tomorrow by the hour. */
  week?: boolean;
  unit?: 'c' | 'f';
}

const STALE_MS = 30 * 60 * 1000;
/** Moved this far and the card follows: a forecast a couple of km away is the same forecast. */
const MOVED_M = 2000;
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Open-Meteo reports Celsius; convert for display only. */
const toUnit = (celsius: number, unit: 'c' | 'f' = 'c') => (unit === 'f' ? (celsius * 9) / 5 + 32 : celsius);
const makeDeg = (unit: 'c' | 'f' = 'c') => (celsius: number) => `${Math.round(toUnit(celsius, unit))}°`;

function placeLine(place: Place): string {
  return [place.name, shortRegion(place.admin), place.country].filter(Boolean).join(', ');
}

/**
 * Weather: city, date and a big accent temperature. Expanded, an interactive
 * curve - today and tomorrow by the hour, or the week's highs - to drag along.
 */
function WeatherBody({ card, expanded, fullscreen, narrow, header, update }: WidgetBodyProps) {
  const data = card.data as WeatherData;
  const deg = makeDeg(data.unit);
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const [error, setError] = useState<string | null>(null);
  /** The place being fetched for. */
  const inflight = useRef<Place | null>(null);

  // Refresh when stale - checked every minute via `now`, and on return to foreground.
  useEffect(() => {
    const place = data.place;
    if (!place || inflight.current === place) return;
    if (data.forecast && data.forecast.daily.sunrise && now - data.forecast.fetchedAt < STALE_MS) return;
    inflight.current = place;
    let target = place;
    // Another city may be picked while this is on its way (from the settings too): its answer is then dropped.
    // (A tour preview isn't in the store: nothing else can change its place.)
    const stillWanted = () => {
      const saved = useRootStore.getState().cards.find((c) => c.id === card.id);
      return !saved || saved.data.place === target;
    };
    const refresh = async () => {
      let locateError: string | null = null;
      // Following the phone: check where it is now (never prompting), and move the card if it has gone somewhere else.
      if (place.here) {
        try {
          const here = await locateHere({ ask: false });
          if (!stillWanted()) return;
          if (distanceMetres(place, here) > MOVED_M || here.name !== place.name) {
            target = here;
            inflight.current = here;
            update({ place: here });
          }
        } catch (e) {
          // Keep the last place it knew, and say why it couldn't check.
          locateError = e instanceof Error ? e.message : 'Couldn’t find where you are';
        }
      }
      const forecast = await fetchForecast(target);
      if (!stillWanted()) return;
      setError(locateError);
      update({ forecast });
    };
    refresh()
      .catch(() => stillWanted() && setError('Couldn’t reach the weather service'))
      .finally(() => {
        if (inflight.current === target) inflight.current = null;
      });
    // `update` is recreated each render; place + staleness drive this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.place, data.forecast?.fetchedAt, now]);

  if (!data.place) {
    return (
      <View style={styles.gap}>
        {header}
        <PlacePicker onPick={(place) => update({ place, forecast: undefined })} />
      </View>
    );
  }

  const forecast = data.forecast;
  const current = forecast ? describeWeather(forecast.current.code, forecast.current.isDay) : null;
  const today = forecast ? placeDate(forecast.daily.time[0], forecast.utcOffsetSeconds) : new Date(now);

  // Half width: place, then the temperature big with its icon, then the sky and the day's high and low.
  const narrowSummary = (
    <View style={styles.narrow}>
      {header}
      <View style={styles.placeRow}>
        {data.place.here ? <LocateFixed size={13} color={colors.accent} /> : null}
        <Text style={[styles.placeNarrow, { color: colors.textMuted, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {placeLine(data.place)}
        </Text>
      </View>
      {forecast && current ? (
        <>
          <View style={styles.tempRow}>
            <Text style={[styles.temp, styles.tempNarrow, { color: colors.accentText, fontFamily: fonts.bold }]}>
              {Math.round(toUnit(forecast.current.temp, data.unit))}
            </Text>
            <Text style={[styles.unit, { color: colors.accentText, fontFamily: fonts.medium }]}>{data.unit === 'f' ? '°F' : '°C'}</Text>
            <View style={styles.fill} />
            <current.Icon size={30} color={colors.accent} strokeWidth={1.8} />
          </View>
          <Text style={[styles.hiLo, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
            {`${current.label}${GAP}↑${deg(forecast.daily.max[0])} ↓${deg(forecast.daily.min[0])}`}
          </Text>
        </>
      ) : error ? null : (
        <ActivityIndicator color={colors.textFaint} />
      )}
    </View>
  );

  const summary = narrow ? narrowSummary : (
    <View style={styles.top}>
      <View style={styles.topText}>
        {header}
        <View style={styles.placeRow}>
          {data.place.here ? <LocateFixed size={14} color={colors.accent} /> : null}
          <Text style={[styles.place, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
            {placeLine(data.place)}
          </Text>
        </View>
        <Text style={[styles.date, { color: colors.textFaint, fontFamily: fonts.medium }]}>
          {`${WEEKDAY_LONG[today.getUTCDay()]}, ${today.getUTCDate()}`}
        </Text>
      </View>
      {forecast && current ? (
        <View style={styles.tempBlock}>
          <View style={styles.tempRow}>
            <Text style={[styles.temp, { color: colors.accentText, fontFamily: fonts.bold }]}>{Math.round(toUnit(forecast.current.temp, data.unit))}</Text>
            <Text style={[styles.unit, { color: colors.accentText, fontFamily: fonts.medium }]}>{data.unit === 'f' ? '°F' : '°C'}</Text>
            <current.Icon size={36} color={colors.accent} strokeWidth={1.8} />
          </View>
          {expanded ? (
            <Text style={[styles.hiLo, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              {`↑${deg(forecast.daily.max[0])}  ↓${deg(forecast.daily.min[0])}`}
            </Text>
          ) : null}
        </View>
      ) : error ? null : (
        <ActivityIndicator color={colors.textFaint} />
      )}
    </View>
  );

  if (!expanded) return summary;

  return (
    <View style={styles.gap}>
      {summary}
      {error ? <Text style={[styles.error, { color: colors.danger, fontFamily: fonts.regular }]}>{error}</Text> : null}
      {forecast ? (
        <ForecastChart forecast={forecast} week={!!data.week} now={now} unit={data.unit} height={fullscreen ? 280 : narrow ? 110 : 150} />
      ) : null}
      {forecast && !narrow ? <Details forecast={forecast} now={now} /> : null}
      <View style={styles.footer}>
        <Pressable onPress={() => update({ week: !data.week })} style={styles.weekToggle} hitSlop={8}>
          <Text style={[styles.footerLabel, { color: colors.text, fontFamily: fonts.semibold }]}>Week</Text>
          <View style={[styles.switch, { backgroundColor: data.week ? colors.accent : colors.surfaceElevated }]}>
            <View
              style={[
                styles.knob,
                { backgroundColor: data.week ? colors.accentInk : colors.textMuted, alignSelf: data.week ? 'flex-end' : 'flex-start' },
              ]}
            />
          </View>
        </Pressable>
      </View>
    </View>
  );
}

/** UV index → its usual name. */
function uvLabel(uv: number): string {
  if (uv < 3) return 'Low';
  if (uv < 6) return 'Moderate';
  if (uv < 8) return 'High';
  if (uv < 11) return 'Very high';
  return 'Extreme';
}

/** US AQI → its usual name. */
function aqiLabel(aqi: number): string {
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Moderate';
  if (aqi <= 150) return 'Unhealthy for sensitive groups';
  if (aqi <= 200) return 'Unhealthy';
  if (aqi <= 300) return 'Very unhealthy';
  return 'Hazardous';
}

/** Sunrise and sunset, the chance of rain, UV, air quality and the moon - shown when the card is open. */
function Details({ forecast, now }: { forecast: Forecast; now: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const offset = forecast.utcOffsetSeconds;
  const { sunrise, sunset, uvMax, rainMax } = forecast.daily;
  const clock = (epoch: number) => {
    const d = placeDate(epoch, offset);
    return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  };
  const moon = moonPhase(now);
  const uv = uvMax?.[0];
  const rain = rainMax?.[0];
  const air = forecast.air;

  const tiles: { key: string; label: string; icon: React.ReactNode; value: string; sub?: string }[] = [];
  if (sunrise?.[0]) tiles.push({ key: 'rise', label: 'SUNRISE', icon: <Sunrise size={20} color={colors.accent} />, value: clock(sunrise[0]) });
  if (sunset?.[0]) tiles.push({ key: 'set', label: 'SUNSET', icon: <Sunset size={20} color={colors.accent} />, value: clock(sunset[0]) });
  if (rain !== undefined) tiles.push({ key: 'rain', label: 'CHANCE OF RAIN', icon: <CloudRain size={20} color={colors.accent} />, value: `${Math.round(rain)}%`, sub: 'today' });
  if (uv !== undefined) tiles.push({ key: 'uv', label: 'UV INDEX', icon: <Sun size={20} color={colors.accent} />, value: String(Math.round(uv)), sub: uvLabel(Math.round(uv)) });
  if (air) tiles.push({ key: 'air', label: 'AIR QUALITY', icon: <Wind size={20} color={colors.accent} />, value: String(Math.round(air.aqi)), sub: aqiLabel(air.aqi) });
  tiles.push({
    key: 'moon',
    label: 'MOON',
    icon: <MoonIcon phase={moon.phase} size={22} lit={colors.accent} dark={colors.borderStrong} />,
    value: moon.name,
    sub: `${Math.round(moon.illumination * 100)}% lit`,
  });

  return (
    <View style={styles.tiles}>
      {tiles.map((tile) => (
        <Surface key={tile.key} material="inset" radius={16} style={styles.tile}>
          <View style={styles.tileTop}>
            {tile.icon}
            <Text style={[styles.tileLabel, { color: colors.textFaint, fontFamily: fonts.bold }]}>{tile.label}</Text>
          </View>
          <Text style={[styles.tileValue, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
            {tile.value}
          </Text>
          {tile.sub ? (
            <Text style={[styles.tileSub, { color: colors.textMuted, fontFamily: fonts.regular }]} numberOfLines={1}>
              {tile.sub}
            </Text>
          ) : null}
        </Surface>
      ))}
    </View>
  );
}

function ForecastChart({
  forecast,
  week,
  now,
  unit,
  height,
}: {
  forecast: Forecast;
  week: boolean;
  now: number;
  unit?: 'c' | 'f';
  height: number;
}) {
  const offset = forecast.utcOffsetSeconds;
  const deg = makeDeg(unit);

  if (week) {
    const { time, max, min, code } = forecast.daily;
    return (
      <TempChart
        key="week"
        height={height}
        values={max}
        initialIndex={0}
        axisLabels={time.map((t, i) => ({ index: i, text: i === 0 ? 'Today' : WEEKDAY[placeDate(t, offset).getUTCDay()] }))}
        describe={(i) => [
          `${WEEKDAY_LONG[placeDate(time[i], offset).getUTCDay()]}${GAP}${describeWeather(code[i]).label}`,
          `high ${deg(max[i])}${GAP}low ${deg(min[i])}`,
        ]}
      />
    );
  }

  // Today + tomorrow, hour by hour, from local midnight.
  const hours = 48;
  const { time, temp, rain, wind } = forecast.hourly;
  const nowIndex = Math.max(0, Math.min(hours - 1, Math.floor((now / 1000 - time[0]) / 3600)));
  return (
    <TempChart
      key="hours"
      height={height}
      values={temp.slice(0, hours)}
      initialIndex={nowIndex}
      dividerIndex={24}
      dividerLabels={['today', 'tomorrow']}
      describe={(i) => [
        `${deg(temp[i])} at ${pad(placeDate(time[i], offset).getUTCHours())}:00`,
        `rain ${Math.round(rain[i])}%${GAP}wind ${Math.round(wind[i])} km/h`,
      ]}
    />
  );
}

function PlacePicker({ onPick, onCancel }: { onPick: (place: Place) => void; onCancel?: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  // Finding the phone can take a while: once this has closed (a city was picked, or Cancel), its answer is no longer wanted.
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  const useMyLocation = () => {
    setLocating(true);
    setLocationError(null);
    locateHere({ ask: true })
      .then((place) => {
        if (!closed.current) onPick(place);
      })
      .catch((e: unknown) => setLocationError(e instanceof Error ? e.message : 'Couldn’t find where you are'))
      .finally(() => setLocating(false));
  };

  // Debounced lookup as you type.
  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      setBusy(false);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      setBusy(true);
      searchPlaces(query)
        .then((places) => !cancelled && setResults(places))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setBusy(false));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <View style={styles.gap}>
      <Pressable onPress={useMyLocation} disabled={locating} style={({ pressed }) => [styles.locate, pressed && { backgroundColor: colors.tilePressed }]}>
        {locating ? <ActivityIndicator size="small" color={colors.accent} /> : <LocateFixed size={18} color={colors.accent} />}
        <Text style={[styles.resultName, { color: colors.accentText, fontFamily: fonts.semibold }]}>Use my location</Text>
      </Pressable>
      {locationError ? <Text style={[styles.error, { color: colors.danger, fontFamily: fonts.regular }]}>{locationError}</Text> : null}
      <Surface material="inset" radius={22} style={styles.search}>
        <Search size={16} color={colors.textFaint} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search for your city"
          placeholderTextColor={colors.textFaint}
          style={[styles.searchInput, { color: colors.text, fontFamily: fonts.regular }]}
        />
        {busy ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
      </Surface>
      {results.map((place) => (
        <Pressable
          key={`${place.latitude},${place.longitude}`}
          onPress={() => onPick(place)}
          style={({ pressed }) => [styles.result, pressed && { backgroundColor: colors.tilePressed }]}
        >
          <Text style={[styles.resultName, { color: colors.text, fontFamily: fonts.semibold }]}>{place.name}</Text>
          <Text style={[styles.resultSub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
            {[shortRegion(place.admin), place.country].filter(Boolean).join(', ')}
          </Text>
        </Pressable>
      ))}
      <View style={styles.footer}>
        <Text style={[styles.privacy, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Only coordinates are sent, to Open-Meteo. Your location is approximate.
        </Text>
        {onCancel ? (
          <Pressable onPress={onCancel} hitSlop={8}>
            <Text style={[styles.footerLabel, { color: colors.text, fontFamily: fonts.medium }]}>Cancel</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** In the card's settings: city and units. */
function WeatherSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as WeatherData;
  const colors = useColors();
  const fonts = useFontFamily();
  const [picking, setPicking] = useState(false);

  return (
    <>
      <SettingRow label={data.place ? `${data.place.here ? 'Following you' : 'City'}: ${data.place.name}` : 'City'}>
        <SmallButton onPress={() => setPicking((p) => !p)} selected={picking}>
          <Text style={[styles.buttonLabel, { color: picking ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
            Change
          </Text>
        </SmallButton>
      </SettingRow>
      {picking ? (
        <PlacePicker
          onPick={(place) => {
            setPicking(false);
            update({ place, forecast: undefined });
          }}
          onCancel={() => setPicking(false)}
        />
      ) : null}
      <SettingRow label="Units">
        {(['c', 'f'] as const).map((unit) => {
          const selected = (data.unit ?? 'c') === unit;
          return (
            <SmallButton key={unit} onPress={() => update({ unit })} selected={selected}>
              <Text style={[styles.buttonLabel, { color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                {unit === 'c' ? '°C' : '°F'}
              </Text>
            </SmallButton>
          );
        })}
      </SettingRow>
    </>
  );
}

export const weatherWidget: WidgetDefinition = {
  polls: true,
  half: true,
  type: 'weather',
  name: 'Weather',
  Icon: CloudSun,
  title: () => 'Today',
  Body: WeatherBody,
  Settings: WeatherSettings,
  summary: (card: RootCard) => {
    const data = card.data as WeatherData;
    if (!data.place) return 'Set your city';
    if (!data.forecast) return data.place.name;
    const deg = makeDeg(data.unit);
    return `${deg(data.forecast.current.temp)} ${describeWeather(data.forecast.current.code).label}${GAP}${data.place.name}`;
  },
};

const styles = StyleSheet.create({
  locate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
  },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tiles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tile: {
    width: '48.5%',
    padding: 12,
    gap: 2,
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  tileLabel: {
    flex: 1,
    fontSize: 10,
    letterSpacing: 0.8,
  },
  tileValue: {
    fontSize: 19,
  },
  tileSub: {
    fontSize: 12,
  },
  gap: {
    gap: 12,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  topText: {
    flex: 1,
    gap: 6,
  },
  place: {
    fontSize: 15,
  },
  placeNarrow: {
    fontSize: 13,
    flexShrink: 1,
  },
  narrow: {
    gap: 4,
  },
  tempNarrow: {
    fontSize: 52,
    lineHeight: 56,
  },
  fill: {
    flex: 1,
  },
  date: {
    fontSize: 14,
  },
  tempBlock: {
    alignItems: 'flex-end',
  },
  tempRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  temp: {
    fontSize: 60,
    lineHeight: 66,
    letterSpacing: -2,
    includeFontPadding: false,
  },
  unit: {
    fontSize: 16,
    alignSelf: 'flex-start',
    marginTop: 8,
    marginRight: 6,
  },
  hiLo: {
    fontSize: 12,
  },
  error: {
    fontSize: 13,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  weekToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  footerLabel: {
    fontSize: 13,
  },
  switch: {
    width: 38,
    height: 22,
    borderRadius: 11,
    padding: 3,
    justifyContent: 'center',
  },
  knob: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  buttonLabel: {
    fontSize: 13,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  result: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 12,
  },
  resultName: {
    fontSize: 15,
  },
  resultSub: {
    fontSize: 12,
  },
  privacy: {
    flex: 1,
    fontSize: 11,
  },
});
