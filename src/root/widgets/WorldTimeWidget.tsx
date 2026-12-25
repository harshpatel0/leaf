import { ArrowDown, ArrowUp, Globe, Plus, Search, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { Surface } from '@/ui/Surface';
import { pad } from '@/utils/formatTime';
import { GAP } from '@/utils/gap';

interface WorldTimeData {
  /** IANA zones, in the order shown. */
  zones?: string[];
}

/** City → IANA time zone. Search matches the city or the country. */
export const CITIES: { city: string; country: string; zone: string }[] = [
  { city: 'Perth', country: 'Australia', zone: 'Australia/Perth' },
  { city: 'Sydney', country: 'Australia', zone: 'Australia/Sydney' },
  { city: 'Melbourne', country: 'Australia', zone: 'Australia/Melbourne' },
  { city: 'Brisbane', country: 'Australia', zone: 'Australia/Brisbane' },
  { city: 'Adelaide', country: 'Australia', zone: 'Australia/Adelaide' },
  { city: 'Darwin', country: 'Australia', zone: 'Australia/Darwin' },
  { city: 'Auckland', country: 'New Zealand', zone: 'Pacific/Auckland' },
  { city: 'Singapore', country: 'Singapore', zone: 'Asia/Singapore' },
  { city: 'Kuala Lumpur', country: 'Malaysia', zone: 'Asia/Kuala_Lumpur' },
  { city: 'Jakarta', country: 'Indonesia', zone: 'Asia/Jakarta' },
  { city: 'Bali', country: 'Indonesia', zone: 'Asia/Makassar' },
  { city: 'Bangkok', country: 'Thailand', zone: 'Asia/Bangkok' },
  { city: 'Ho Chi Minh City', country: 'Vietnam', zone: 'Asia/Ho_Chi_Minh' },
  { city: 'Manila', country: 'Philippines', zone: 'Asia/Manila' },
  { city: 'Hong Kong', country: 'China', zone: 'Asia/Hong_Kong' },
  { city: 'Shanghai', country: 'China', zone: 'Asia/Shanghai' },
  { city: 'Beijing', country: 'China', zone: 'Asia/Shanghai' },
  { city: 'Taipei', country: 'Taiwan', zone: 'Asia/Taipei' },
  { city: 'Tokyo', country: 'Japan', zone: 'Asia/Tokyo' },
  { city: 'Seoul', country: 'South Korea', zone: 'Asia/Seoul' },
  { city: 'Mumbai', country: 'India', zone: 'Asia/Kolkata' },
  { city: 'Delhi', country: 'India', zone: 'Asia/Kolkata' },
  { city: 'Kathmandu', country: 'Nepal', zone: 'Asia/Kathmandu' },
  { city: 'Dhaka', country: 'Bangladesh', zone: 'Asia/Dhaka' },
  { city: 'Karachi', country: 'Pakistan', zone: 'Asia/Karachi' },
  { city: 'Dubai', country: 'UAE', zone: 'Asia/Dubai' },
  { city: 'Doha', country: 'Qatar', zone: 'Asia/Qatar' },
  { city: 'Riyadh', country: 'Saudi Arabia', zone: 'Asia/Riyadh' },
  { city: 'Tel Aviv', country: 'Israel', zone: 'Asia/Jerusalem' },
  { city: 'Istanbul', country: 'Türkiye', zone: 'Europe/Istanbul' },
  { city: 'Moscow', country: 'Russia', zone: 'Europe/Moscow' },
  { city: 'Cairo', country: 'Egypt', zone: 'Africa/Cairo' },
  { city: 'Nairobi', country: 'Kenya', zone: 'Africa/Nairobi' },
  { city: 'Johannesburg', country: 'South Africa', zone: 'Africa/Johannesburg' },
  { city: 'Lagos', country: 'Nigeria', zone: 'Africa/Lagos' },
  { city: 'Athens', country: 'Greece', zone: 'Europe/Athens' },
  { city: 'Berlin', country: 'Germany', zone: 'Europe/Berlin' },
  { city: 'Paris', country: 'France', zone: 'Europe/Paris' },
  { city: 'Amsterdam', country: 'Netherlands', zone: 'Europe/Amsterdam' },
  { city: 'Rome', country: 'Italy', zone: 'Europe/Rome' },
  { city: 'Madrid', country: 'Spain', zone: 'Europe/Madrid' },
  { city: 'Zurich', country: 'Switzerland', zone: 'Europe/Zurich' },
  { city: 'Stockholm', country: 'Sweden', zone: 'Europe/Stockholm' },
  { city: 'London', country: 'United Kingdom', zone: 'Europe/London' },
  { city: 'Dublin', country: 'Ireland', zone: 'Europe/Dublin' },
  { city: 'Lisbon', country: 'Portugal', zone: 'Europe/Lisbon' },
  { city: 'Reykjavík', country: 'Iceland', zone: 'Atlantic/Reykjavik' },
  { city: 'São Paulo', country: 'Brazil', zone: 'America/Sao_Paulo' },
  { city: 'Buenos Aires', country: 'Argentina', zone: 'America/Argentina/Buenos_Aires' },
  { city: 'Santiago', country: 'Chile', zone: 'America/Santiago' },
  { city: 'Bogotá', country: 'Colombia', zone: 'America/Bogota' },
  { city: 'Mexico City', country: 'Mexico', zone: 'America/Mexico_City' },
  { city: 'New York', country: 'United States', zone: 'America/New_York' },
  { city: 'Toronto', country: 'Canada', zone: 'America/Toronto' },
  { city: 'Chicago', country: 'United States', zone: 'America/Chicago' },
  { city: 'Denver', country: 'United States', zone: 'America/Denver' },
  { city: 'Los Angeles', country: 'United States', zone: 'America/Los_Angeles' },
  { city: 'San Francisco', country: 'United States', zone: 'America/Los_Angeles' },
  { city: 'Vancouver', country: 'Canada', zone: 'America/Vancouver' },
  { city: 'Anchorage', country: 'United States', zone: 'America/Anchorage' },
  { city: 'Honolulu', country: 'United States', zone: 'Pacific/Honolulu' },
];

export const DEFAULT_ZONES = ['Europe/London', 'America/New_York', 'Asia/Tokyo'];

export function cityFor(zone: string): string {
  return CITIES.find((c) => c.zone === zone)?.city ?? zone.split('/').pop()?.replace(/_/g, ' ') ?? zone;
}

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** What people call places, to the name the list uses ("usa", "nyc", "turkey"). */
const PLACE_ALIASES: Record<string, string> = {
  usa: 'united states', us: 'united states', america: 'united states', states: 'united states', uk: 'united kingdom',
  britain: 'united kingdom', england: 'united kingdom', 'great britain': 'united kingdom', uae: 'uae', emirates: 'uae',
  turkey: 'turkiye', korea: 'south korea', holland: 'netherlands', nyc: 'new york', 'new york city': 'new york',
  la: 'los angeles', sf: 'san francisco', 'ho chi minh': 'ho chi minh city', saigon: 'ho chi minh city', 'kl': 'kuala lumpur',
  'hk': 'hong kong', 'sth africa': 'south africa', 'new zealand': 'new zealand', nz: 'new zealand', 'sao paulo': 'sao paulo',
};

/**
 * The places in the built-in list that a name stands for: a city ("nairobi"), or a country's cities ("kenya",
 * up to four different zones - "australia" gives Perth, Sydney...). Spelling and accents are forgiven; names it
 * doesn't know give nothing (it never looks anything up online).
 */
export function placesNamed(name: string): (typeof CITIES)[number][] {
  const typed = plain(name).replace(/^the\s+/, '');
  const n = PLACE_ALIASES[typed] ?? typed;
  if (n.length < 2) return [];
  const pick = (test: (c: (typeof CITIES)[number]) => boolean) => {
    const seen = new Set<string>();
    return CITIES.filter(test).filter((c) => (seen.has(c.zone) ? false : (seen.add(c.zone), true))).slice(0, 4);
  };
  const exactCity = pick((c) => plain(c.city) === n);
  if (exactCity.length) return exactCity;
  const exactCountry = pick((c) => plain(c.country) === n);
  if (exactCountry.length) return exactCountry;
  if (n.length < 3) return [];
  return pick((c) => plain(c.city).startsWith(n)).length ? pick((c) => plain(c.city).startsWith(n)) : pick((c) => plain(c.country).startsWith(n));
}

/** Wall-clock parts in a zone, via the device's time zone data. */
export function partsIn(zone: string, at: number): { hour: number; minute: number; dayKey: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { hour: get('hour'), minute: get('minute'), dayKey: get('year') * 10000 + get('month') * 100 + get('day') };
}

/** Offset of a zone from local time, in minutes. */
export function offsetMinutes(zone: string, at: number): number {
  const there = partsIn(zone, at);
  const local = new Date(at);
  const localDay = local.getFullYear() * 10000 + (local.getMonth() + 1) * 100 + local.getDate();
  const dayDelta = there.dayKey === localDay ? 0 : there.dayKey > localDay ? 1 : -1;
  return dayDelta * 1440 + (there.hour * 60 + there.minute) - (local.getHours() * 60 + local.getMinutes());
}


export function describeOffset(minutes: number): string {
  if (minutes === 0) return 'Same time';
  const sign = minutes > 0 ? '+' : '−';
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${h}h${m ? ` ${m}m` : ''}`;
}

/** World time: the time in the cities you care about, and how far ahead or behind they are. */
function WorldTimeBody({ card, expanded, fullscreen, narrow, header, update }: WidgetBodyProps) {
  const data = card.data as WorldTimeData;
  const zones = data.zones ?? DEFAULT_ZONES;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const shown = expanded || fullscreen ? zones : zones.slice(0, 2);

  return (
    <View style={styles.gap}>
      {header}
      {shown.map((zone) => {
        const { hour, minute } = partsIn(zone, now);
        const offset = offsetMinutes(zone, now);
        const day = offset + new Date(now).getHours() * 60 + new Date(now).getMinutes();
        const dayLabel = day >= 1440 ? 'Tomorrow' : day < 0 ? 'Yesterday' : 'Today';
        if (narrow) {
          // Half width: each city is its own block - name, the time big, then how it relates to yours.
          return (
            <View key={zone} style={styles.block}>
              <View style={styles.blockTop}>
                <Text style={[styles.cityNarrow, { color: colors.textMuted, fontFamily: fonts.semibold }]} numberOfLines={1}>
                  {cityFor(zone)}
                </Text>
                {expanded || fullscreen ? (
                  <Pressable hitSlop={10} onPress={() => update({ zones: zones.filter((z) => z !== zone) })}>
                    <X size={14} color={colors.textFaint} />
                  </Pressable>
                ) : null}
              </View>
              <Text style={[styles.timeNarrow, { color: colors.text, fontFamily: fonts.bold }]}>
                {pad(hour)}:{pad(minute)}
              </Text>
              <Text style={[styles.offset, { color: colors.textFaint, fontFamily: fonts.medium }]} numberOfLines={1}>
                {dayLabel}{GAP}{describeOffset(offset)}
              </Text>
            </View>
          );
        }
        return (
          <View key={zone} style={styles.row}>
            <View style={styles.cityCol}>
              <Text style={[styles.city, { color: colors.text, fontFamily: fonts.bold }]} numberOfLines={1}>
                {cityFor(zone)}
              </Text>
              <Text style={[styles.offset, { color: colors.textFaint, fontFamily: fonts.medium }]}>
                {dayLabel}{GAP}{describeOffset(offset)}
              </Text>
            </View>
            <Text style={[styles.time, { color: colors.text, fontFamily: fonts.bold }]}>
              {pad(hour)}:{pad(minute)}
            </Text>
            {expanded || fullscreen ? (
              <Pressable hitSlop={10} onPress={() => update({ zones: zones.filter((z) => z !== zone) })}>
                <X size={16} color={colors.textFaint} />
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {expanded || fullscreen ? <CityPicker onPick={(zone) => update({ zones: [...zones.filter((z) => z !== zone), zone] })} /> : null}
    </View>
  );
}

function CityPicker({ onPick, limit = 5 }: { onPick: (zone: string) => void; limit?: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const q = plain(query);
    if (!q) return [];
    return CITIES.filter((c) => plain(c.city).includes(q) || plain(c.country).includes(q)).slice(0, limit);
  }, [query, limit]);

  return (
    <View style={styles.gap}>
      <Surface material="inset" radius={22} style={styles.search}>
        <Search size={16} color={colors.textFaint} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Add a city"
          placeholderTextColor={colors.textFaint}
          style={[styles.searchInput, { color: colors.text, fontFamily: fonts.regular }]}
        />
      </Surface>
      {matches.map((c) => (
        <Pressable
          key={`${c.city}-${c.zone}`}
          onPress={() => {
            onPick(c.zone);
            setQuery('');
          }}
          style={styles.match}
        >
          <Plus size={16} color={colors.accent} />
          <Text style={[styles.matchLabel, { color: colors.text, fontFamily: fonts.medium }]}>
            {c.city}
            <Text style={{ color: colors.textFaint }}> {c.country}</Text>
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Your cities in order - move, remove, add. Opened out, the search lists more matches. */
function WorldTimeSettings({ card, update, expanded }: WidgetSettingsProps) {
  const zones = (card.data as WorldTimeData).zones ?? DEFAULT_ZONES;
  const colors = useColors();
  const move = (index: number, by: number) => {
    const next = [...zones];
    const [zone] = next.splice(index, 1);
    next.splice(index + by, 0, zone);
    update({ zones: next });
  };
  return (
    <>
      {zones.map((zone, index) => (
        <SettingRow key={zone} label={cityFor(zone)}>
          <SmallButton disabled={index === 0} onPress={() => move(index, -1)}>
            <ArrowUp size={16} color={colors.text} />
          </SmallButton>
          <SmallButton disabled={index === zones.length - 1} onPress={() => move(index, 1)}>
            <ArrowDown size={16} color={colors.text} />
          </SmallButton>
          <SmallButton onPress={() => update({ zones: zones.filter((z) => z !== zone) })}>
            <X size={16} color={colors.text} />
          </SmallButton>
        </SettingRow>
      ))}
      <View style={styles.pickerGap}>
        <CityPicker limit={expanded ? 20 : 5} onPick={(zone) => update({ zones: [...zones.filter((z) => z !== zone), zone] })} />
      </View>
    </>
  );
}

export const worldTimeWidget: WidgetDefinition = {
  half: true,
  type: 'worldtime',
  name: 'World time',
  Icon: Globe,
  title: () => 'World time',
  Body: WorldTimeBody,
  Settings: WorldTimeSettings,
  summary: (card: RootCard) => {
    const zones = (card.data as WorldTimeData).zones ?? DEFAULT_ZONES;
    const now = Date.now();
    return zones
      .slice(0, 3)
      .map((zone) => {
        const { hour, minute } = partsIn(zone, now);
        return `${cityFor(zone)} ${pad(hour)}:${pad(minute)}`;
      })
      .join(GAP);
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cityCol: {
    flex: 1,
    gap: 1,
  },
  city: {
    fontSize: 17,
  },
  offset: {
    fontSize: 12,
  },
  block: {
    gap: 0,
  },
  blockTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  cityNarrow: {
    flexShrink: 1,
    fontSize: 13,
  },
  timeNarrow: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  time: {
    fontSize: 26,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  match: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  matchLabel: {
    fontSize: 15,
  },
  pickerGap: {
    paddingTop: 10,
  },
});
