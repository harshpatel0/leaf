import { CloudSun, Search } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { fetchForecast, placeDate, searchPlaces, type Forecast, type Place } from '@/root/widgets/weather/api';
import { describeWeather } from '@/root/widgets/weather/codes';
import { TempChart } from '@/root/widgets/weather/TempChart';
import { CountUp } from '@/ui/CountUp';
import { Surface } from '@/ui/Surface';

interface WeatherData {
  place?: Place;
  forecast?: Forecast;
  /** Chart shows the week's highs instead of today + tomorrow by the hour. */
  week?: boolean;
  unit?: 'c' | 'f';
}

const STALE_MS = 30 * 60 * 1000;
const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n: number) => String(n).padStart(2, '0');
/** Open-Meteo reports Celsius; convert for display only. */
const toUnit = (celsius: number, unit: 'c' | 'f' = 'c') => (unit === 'f' ? (celsius * 9) / 5 + 32 : celsius);
const makeDeg = (unit: 'c' | 'f' = 'c') => (celsius: number) => `${Math.round(toUnit(celsius, unit))}°`;

function placeLine(place: Place): string {
  return [place.name, place.admin, place.country].filter(Boolean).join(', ');
}

/**
 * Weather: city, date and a big accent temperature. Expanded, an interactive
 * curve — today and tomorrow by the hour, or the week's highs — to drag along.
 */
function WeatherBody({ card, expanded, fullscreen, header, update }: WidgetBodyProps) {
  const data = card.data as WeatherData;
  const deg = makeDeg(data.unit);
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const [error, setError] = useState<string | null>(null);
  const inflight = useRef(false);

  // Refresh when stale — checked every minute via `now`, and on return to foreground.
  useEffect(() => {
    const place = data.place;
    if (!place || inflight.current) return;
    if (data.forecast && now - data.forecast.fetchedAt < STALE_MS) return;
    inflight.current = true;
    fetchForecast(place)
      .then((forecast) => {
        setError(null);
        update({ forecast });
      })
      .catch(() => setError('Couldn’t reach the weather service'))
      .finally(() => {
        inflight.current = false;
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

  const summary = (
    <View style={styles.top}>
      <View style={styles.topText}>
        {header}
        <Text style={[styles.place, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {placeLine(data.place)}
        </Text>
        <Text style={[styles.date, { color: colors.textFaint, fontFamily: fonts.medium }]}>
          {`${WEEKDAY_LONG[today.getUTCDay()]}, ${today.getUTCDate()}`}
        </Text>
      </View>
      {forecast && current ? (
        <View style={styles.tempBlock}>
          <View style={styles.tempRow}>
            <CountUp value={Math.round(toUnit(forecast.current.temp, data.unit))} style={[styles.temp, { color: colors.accent, fontFamily: fonts.bold }]} />
            <Text style={[styles.unit, { color: colors.accent, fontFamily: fonts.medium }]}>{data.unit === 'f' ? '°F' : '°C'}</Text>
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
        <ForecastChart forecast={forecast} week={!!data.week} now={now} unit={data.unit} height={fullscreen ? 280 : 150} />
      ) : null}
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
          `${WEEKDAY_LONG[placeDate(time[i], offset).getUTCDay()]} · ${describeWeather(code[i]).label}`,
          `high ${deg(max[i])} · low ${deg(min[i])}`,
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
        `rain ${Math.round(rain[i])}% · wind ${Math.round(wind[i])} km/h`,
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

  // Debounced lookup as you type.
  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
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
            {[place.admin, place.country].filter(Boolean).join(', ')}
          </Text>
        </Pressable>
      ))}
      <View style={styles.footer}>
        <Text style={[styles.privacy, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Only the city’s coordinates are sent, to Open-Meteo.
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
      <SettingRow label={data.place ? `City · ${data.place.name}` : 'City'}>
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
    return `${deg(data.forecast.current.temp)} ${describeWeather(data.forecast.current.code).label} · ${data.place.name}`;
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  topText: {
    flex: 1,
    gap: 6,
  },
  place: {
    fontSize: 15,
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
