import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { CalendarClock, CalendarDays, Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { PinnedLine } from '@/root/PinnedLine';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { pad } from '@/utils/formatTime';
import { GAP } from '@/utils/gap';

interface CountdownEvent {
  id: string;
  name: string;
  /** The day, "YYYY-MM-DD", in the phone's own time zone. */
  date: string;
}

interface CountdownData {
  events?: CountdownEvent[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 86_400_000;

/** A Date to its "YYYY-MM-DD" (the local day). */
const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "YYYY-MM-DD" to that day at local midnight. */
export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Whole days from today to the event: 0 today, 1 tomorrow, -1 yesterday. */
export function daysUntil(key: string, now: number): number {
  const today = new Date(now);
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return Math.round((fromKey(key).getTime() - midnight) / DAY_MS);
}

function prettyDate(key: string): string {
  const d = fromKey(key);
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** The days as a headline figure plus a small word: "12" "days", "Today", "3" "days ago". */
export function daysLabel(days: number): { big: string; small: string } {
  if (days === 0) return { big: 'Today', small: '' };
  if (days === 1) return { big: 'Tomorrow', small: '' };
  if (days === -1) return { big: 'Yesterday', small: '' };
  if (days > 1) return { big: String(days), small: 'days' };
  return { big: String(-days), small: 'days ago' };
}

/** Upcoming first (soonest at the top), then the ones gone by (most recent first). */
function ordered(events: CountdownEvent[], now: number): CountdownEvent[] {
  const withDays = events.map((event) => ({ event, days: daysUntil(event.date, now) }));
  const upcoming = withDays.filter((e) => e.days >= 0).sort((a, b) => a.days - b.days);
  const past = withDays.filter((e) => e.days < 0).sort((a, b) => b.days - a.days);
  return [...upcoming, ...past].map((e) => e.event);
}

/**
 * Countdown: an event with a name and a date - "Perth trip", 12 Dec - and how many days are left.
 * The card leads with the soonest one; open it to see them all and add another.
 */
function CountdownBody({ card, expanded, fullscreen, narrow, header, update }: WidgetBodyProps) {
  const data = card.data as CountdownData;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const events = ordered(data.events ?? [], now);
  const open = expanded || fullscreen;
  const next = events.find((event) => daysUntil(event.date, now) >= 0) ?? events[0];

  const [name, setName] = useState('');
  const [picked, setPicked] = useState<Date | null>(null);
  const canAdd = name.trim().length > 0 && picked !== null;

  const pickDate = () => {
    const tomorrow = new Date(now + DAY_MS);
    DateTimePickerAndroid.open({
      value: picked ?? tomorrow,
      mode: 'date',
      onValueChange: (_event, date) => setPicked(date),
    });
  };

  const add = () => {
    if (!canAdd || !picked) return;
    haptics.success();
    const event: CountdownEvent = { id: `cd_${Date.now()}`, name: name.trim(), date: toKey(picked) };
    update({ events: [...(data.events ?? []), event] });
    setName('');
    setPicked(null);
  };

  const remove = (id: string) => {
    haptics.step();
    update({ events: (data.events ?? []).filter((event) => event.id !== id) });
  };

  const headline = next ? daysLabel(daysUntil(next.date, now)) : null;

  return (
    <View style={styles.gap}>
      <View style={narrow ? undefined : styles.top}>
        <View style={narrow ? undefined : styles.headerCol}>{header}</View>
        {/* Collapsed: the soonest event, right on the header line (half width: big, below the title). */}
        {!open && next && headline && !narrow ? (
          <View style={styles.headline}>
            <Text style={[styles.big, { color: colors.accentText, fontFamily: fonts.bold }]}>{headline.big}</Text>
            {headline.small ? <Text style={[styles.small, { color: colors.accentText, fontFamily: fonts.medium }]}>{headline.small}</Text> : null}
          </View>
        ) : null}
      </View>

      {!open && narrow && next && headline ? (
        <View style={styles.headline}>
          <Text style={[styles.big, styles.bigNarrow, { color: colors.accentText, fontFamily: fonts.bold }]}>{headline.big}</Text>
          {headline.small ? <Text style={[styles.small, { color: colors.accentText, fontFamily: fonts.medium }]}>{headline.small}</Text> : null}
        </View>
      ) : null}

      {!open ? (
        <Text style={[styles.name, { color: next ? colors.text : colors.textFaint, fontFamily: fonts.semibold }]} numberOfLines={1}>
          {next ? next.name : 'Tap the title to add an event'}
        </Text>
      ) : null}

      {open ? (
        <View style={styles.list}>
          {events.length === 0 ? (
            <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
              Nothing to count down to yet. Name an event and pick its date below.
            </Text>
          ) : null}
          {events.map((event) => {
            const days = daysUntil(event.date, now);
            const label = daysLabel(days);
            const gone = days < 0;
            return (
              <View key={event.id} style={[styles.row, narrow && styles.rowNarrow]}>
                <View style={styles.rowText}>
                  <Text style={[styles.rowName, narrow && styles.rowNameNarrow, { color: gone ? colors.textMuted : colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
                    {event.name}
                  </Text>
                  {narrow ? null : <Text style={[styles.rowDate, { color: colors.textFaint, fontFamily: fonts.regular }]}>{prettyDate(event.date)}</Text>}
                </View>
                <View style={styles.rowDays}>
                  <Text
                    style={[styles.rowBig, { color: gone ? colors.textFaint : days === 0 ? colors.accentText : colors.text, fontFamily: fonts.bold }]}
                  >
                    {label.big}
                  </Text>
                  {label.small ? <Text style={[styles.rowSmall, { color: colors.textFaint, fontFamily: fonts.medium }]}>{label.small}</Text> : null}
                </View>
                <Pressable hitSlop={10} onPress={() => remove(event.id)}>
                  <X size={narrow ? 14 : 16} color={colors.textFaint} />
                </Pressable>
              </View>
            );
          })}

          {/* Add one: a name, a date from the picker, done. */}
          <Surface material="inset" radius={20} style={styles.form}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Event name"
              placeholderTextColor={colors.textFaint}
              returnKeyType="done"
              maxLength={40}
              style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
            />
            <View style={styles.formRow}>
              <PressableSurface material="card" radius={16} style={styles.dateButton} onPress={pickDate}>
                <CalendarDays size={16} color={picked ? colors.accent : colors.textMuted} />
                <Text style={[styles.dateLabel, { color: picked ? colors.text : colors.textMuted, fontFamily: fonts.medium }]}>
                  {picked ? prettyDate(toKey(picked)) : 'Pick a date'}
                </Text>
              </PressableSurface>
              <PressableSurface
                material={canAdd ? 'accent' : 'card'}
                radius={16}
                style={styles.addButton}
                onPress={canAdd ? add : undefined}
              >
                <Plus size={18} color={canAdd ? colors.accentInk : colors.textFaint} />
              </PressableSurface>
            </View>
          </Surface>
        </View>
      ) : null}
    </View>
  );
}

/** Pinned to Tiles: "Countdown: Perth trip · 12 days". */
function CountdownPinned({ card }: { card: RootCard }) {
  const now = useNow();
  const events = ordered((card.data as CountdownData).events ?? [], now);
  const next = events.find((event) => daysUntil(event.date, now) >= 0) ?? events[0];
  const label = next ? daysLabel(daysUntil(next.date, now)) : null;
  const info = next && label ? `${next.name}${GAP}${label.small ? `${label.big} ${label.small}` : label.big}` : 'No events yet';
  return <PinnedLine name="Countdown" info={info} fraction={null} onPress={() => {}} />;
}

export const countdownWidget: WidgetDefinition = {
  type: 'countdown',
  half: true,
  name: 'Countdown',
  Icon: CalendarClock,
  title: () => 'Countdown',
  Body: CountdownBody,
  Pinned: CountdownPinned,
  summary: (card: RootCard) => {
    const events = (card.data as CountdownData).events ?? [];
    const now = Date.now();
    const next = ordered(events, now).find((event) => daysUntil(event.date, now) >= 0);
    if (!next) return events.length > 0 ? 'All gone by' : 'Add an event';
    const label = daysLabel(daysUntil(next.date, now));
    return `${next.name}${GAP}${label.small ? `${label.big} ${label.small}` : label.big}`;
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
  headerCol: {
    flex: 1,
  },
  headline: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  big: {
    fontSize: 30,
    letterSpacing: -0.5,
  },
  small: {
    fontSize: 14,
  },
  bigNarrow: {
    fontSize: 44,
    lineHeight: 48,
  },
  rowNarrow: {
    gap: 8,
  },
  rowNameNarrow: {
    fontSize: 14,
  },
  name: {
    fontSize: 16,
  },
  list: {
    gap: 14,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: 16,
  },
  rowDate: {
    fontSize: 12,
  },
  rowDays: {
    alignItems: 'flex-end',
  },
  rowBig: {
    fontSize: 20,
    fontVariant: ['tabular-nums'],
  },
  rowSmall: {
    fontSize: 11,
  },
  form: {
    padding: 12,
    gap: 10,
  },
  input: {
    height: 40,
    fontSize: 15,
    paddingHorizontal: 6,
    paddingVertical: 0,
  },
  formRow: {
    flexDirection: 'row',
    gap: 8,
  },
  dateButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 14,
  },
  dateLabel: {
    fontSize: 14,
  },
  addButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
