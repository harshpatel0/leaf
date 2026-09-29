import {
  getCalendarPermissions,
  getCalendars,
  listEvents,
  requestCalendarPermissions,
  type ExpoCalendar,
  type ExpoCalendarEvent,
} from 'expo-calendar';
import { ArrowLeft, ArrowRight, CalendarDays, Check } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function startOfDay(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Monday of the week containing `t`. */
function startOfWeek(t: number): number {
  const day = new Date(t).getDay();
  return startOfDay(t) - ((day + 6) % 7) * DAY_MS;
}

interface CalendarData {
  /** Calendars left out of the card. */
  hiddenCalendarIds?: string[];
  /** Leave out all-day events (birthdays, holidays). */
  hideAllDay?: boolean;
}

interface DayEvent {
  id: string;
  title: string;
  start: number;
  end: number;
  allDay: boolean;
  location: string | null;
  event: ExpoCalendarEvent;
}

/**
 * Calendar: the selected day big ("Monday / October 12") with an accent count
 * of its events, a week strip to pick a day (← → for other weeks), and that
 * day's events — tap one to open it in your calendar app. Reads the phone's
 * calendars on-device; nothing leaves the phone.
 */
function CalendarBody({ card, expanded, fullscreen, header }: WidgetBodyProps) {
  const data = card.data as CalendarData;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const today = startOfDay(now);
  const [selected, setSelected] = useState(today);
  const [granted, setGranted] = useState<boolean | null>(null);
  const [events, setEvents] = useState<DayEvent[]>([]);
  const weekStart = startOfWeek(selected);

  useEffect(() => {
    let cancelled = false;
    getCalendarPermissions()
      .then((p) => !cancelled && setGranted(p.granted))
      .catch(() => !cancelled && setGranted(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const hiddenKey = (data.hiddenCalendarIds ?? []).join(',');
  const hideAllDay = !!data.hideAllDay;
  const load = useCallback(async () => {
    const hidden = new Set(hiddenKey.split(','));
    const calendars = (await getCalendars()).filter((c) => c.isVisible !== false && !hidden.has(c.id));
    if (calendars.length === 0) return setEvents([]);
    const list = await listEvents(calendars, new Date(weekStart), new Date(weekStart + 7 * DAY_MS));
    setEvents(
      list
        .map((event) => ({
          id: event.id,
          title: event.title || '(No title)',
          start: new Date(event.startDate).getTime(),
          end: new Date(event.endDate).getTime(),
          allDay: !!event.allDay,
          location: event.location,
          event,
        }))
        .filter((e) => !(hideAllDay && e.allDay))
        .sort((a, b) => a.start - b.start),
    );
  }, [weekStart, hiddenKey, hideAllDay]);

  // Reload for the shown week, and each minute (new or changed events).
  useEffect(() => {
    if (granted) void load().catch(() => setEvents([]));
  }, [granted, load, now]);

  const dayEvents = useMemo(
    () => events.filter((e) => e.start < selected + DAY_MS && e.end > selected),
    [events, selected],
  );

  const date = new Date(selected);

  if (granted === false) {
    return (
      <View style={styles.gap}>
        {header}
        <PressableSurface
          material="accent"
          radius={20}
          style={styles.grant}
          onPress={() => {
            haptics.select();
            void requestCalendarPermissions().then((p) => setGranted(p.granted));
          }}
        >
          <Text style={[styles.grantLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Show my calendar</Text>
        </PressableSurface>
        <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Canopy reads your calendars on the phone to show your events. Nothing is sent anywhere.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      <View style={styles.top}>
        <View style={styles.headerCol}>
          <Text style={[styles.weekday, { color: colors.text, fontFamily: fonts.bold }]}>{WEEKDAYS[date.getDay()]}</Text>
          {header}
        </View>
        {dayEvents.length > 0 || selected === today ? (
          <Surface material="accent" radius={16} style={styles.count}>
            <Text style={[styles.countLabel, { color: colors.accentInk, fontFamily: fonts.bold }]}>{dayEvents.length}</Text>
          </Surface>
        ) : null}
      </View>

      {expanded || fullscreen ? (
        <View style={styles.week}>
          <Pressable hitSlop={8} onPress={() => setSelected(selected - 7 * DAY_MS)}>
            <ArrowLeft size={20} color={colors.textMuted} />
          </Pressable>
          {Array.from({ length: 7 }, (_, i) => {
            const day = weekStart + i * DAY_MS;
            const d = new Date(day);
            const isSelected = day === selected;
            const hasEvents = events.some((e) => e.start < day + DAY_MS && e.end > day);
            return (
              <Pressable
                key={day}
                onPress={() => {
                  haptics.tick();
                  setSelected(day);
                }}
                style={styles.dayCell}
              >
                {isSelected ? <Surface material="inset" radius={12} style={StyleSheet.absoluteFill} /> : null}
                <Text
                  style={[
                    styles.dayName,
                    { color: isSelected ? colors.accent : day === today ? colors.text : colors.textMuted, fontFamily: fonts.medium },
                  ]}
                >
                  {WEEKDAYS[d.getDay()].slice(0, 3)}
                </Text>
                <Text style={[styles.dayNumber, { color: isSelected ? colors.accent : colors.text, fontFamily: fonts.semibold }]}>
                  {d.getDate()}
                </Text>
                <View style={[styles.dot, { backgroundColor: hasEvents ? colors.accent : 'transparent' }]} />
              </Pressable>
            );
          })}
          <Pressable hitSlop={8} onPress={() => setSelected(selected + 7 * DAY_MS)}>
            <ArrowRight size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : null}

      {dayEvents.length === 0 ? (
        <Text style={[styles.none, { color: colors.textFaint, fontFamily: fonts.regular }]}>No events on this day.</Text>
      ) : (
        (expanded || fullscreen ? dayEvents : dayEvents.slice(0, 2)).map((e) => (
          <Pressable
            key={e.id}
            onPress={() => void e.event.openInCalendar().catch(() => {})}
            style={({ pressed }) => [styles.event, { borderTopColor: colors.border }, pressed && styles.pressed]}
          >
            <View style={styles.eventText}>
              <Text style={[styles.eventTitle, { color: colors.text, fontFamily: fonts.semibold }]} numberOfLines={1}>
                {e.title}
              </Text>
              {e.location ? (
                <Text style={[styles.eventSub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={1}>
                  {e.location}
                </Text>
              ) : null}
            </View>
            <Text style={[styles.eventTime, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              {e.allDay ? 'All day' : `${formatClock(e.start)} – ${formatClock(e.end)}`}
            </Text>
          </Pressable>
        ))
      )}
    </View>
  );
}

/** Which of the phone's calendars the card shows, and whether all-day events count. */
function CalendarSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as CalendarData;
  const colors = useColors();
  const fonts = useFontFamily();
  const [calendars, setCalendars] = useState<ExpoCalendar[] | null>(null);
  const hidden = data.hiddenCalendarIds ?? [];

  useEffect(() => {
    let cancelled = false;
    getCalendars()
      .then((list) => !cancelled && setCalendars(list.filter((c) => c.isVisible !== false)))
      .catch(() => !cancelled && setCalendars([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = (id: string) => {
    haptics.tick();
    update({ hiddenCalendarIds: hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id] });
  };

  return (
    <>
      <SettingRow label="All-day events">
        <SmallButton selected={!data.hideAllDay} onPress={() => update({ hideAllDay: !data.hideAllDay })}>
          <Text style={[styles.buttonLabel, { color: !data.hideAllDay ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
            {data.hideAllDay ? 'Hidden' : 'Shown'}
          </Text>
        </SmallButton>
      </SettingRow>
      {calendars === null ? null : calendars.length === 0 ? (
        <Text style={[styles.none, { color: colors.textFaint, fontFamily: fonts.regular }]}>No calendars to choose from yet.</Text>
      ) : (
        calendars.map((c) => {
          const shown = !hidden.includes(c.id);
          return (
            <SettingRow key={c.id} label={c.title || 'Calendar'}>
              <View style={[styles.swatch, { backgroundColor: c.color ?? colors.textFaint }]} />
              <SmallButton selected={shown} onPress={() => toggle(c.id)}>
                {shown ? <Check size={16} color={colors.accentInk} strokeWidth={3} /> : <View style={styles.emptyCheck} />}
              </SmallButton>
            </SettingRow>
          );
        })
      )}
    </>
  );
}

export const calendarWidget: WidgetDefinition = {
  type: 'calendar',
  name: 'Calendar',
  Icon: CalendarDays,
  // "October 12" — Ratio's big date title.
  title: () => {
    const d = new Date();
    return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  },
  Body: CalendarBody,
  Settings: CalendarSettings,
  summary: () => {
    const d = new Date();
    return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 12,
  },
  buttonLabel: {
    fontSize: 13,
  },
  swatch: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  emptyCheck: {
    width: 16,
    height: 16,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
  },
  headerCol: {
    flex: 1,
    gap: 2,
  },
  weekday: {
    fontSize: 16,
  },
  count: {
    minWidth: 52,
    height: 32,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  countLabel: {
    fontSize: 16,
  },
  week: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    gap: 2,
  },
  dayName: {
    fontSize: 11,
  },
  dayNumber: {
    fontSize: 14,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  none: {
    fontSize: 14,
  },
  event: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pressed: {
    opacity: 0.6,
  },
  eventText: {
    flex: 1,
    gap: 2,
  },
  eventTitle: {
    fontSize: 15,
  },
  eventSub: {
    fontSize: 12,
  },
  eventTime: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  grant: {
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grantLabel: {
    fontSize: 15,
  },
  note: {
    fontSize: 12,
    lineHeight: 17,
  },
});
