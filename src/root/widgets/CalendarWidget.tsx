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

import { PageId } from '@/consts/pages';
import { useRootStore, type RootCard } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { PinnedLine } from '@/root/PinnedLine';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatClock } from '@/utils/formatTime';
import { calendarSummary, refreshCalendarCache } from '@/root/widgets/calendar/upcoming';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function startOfDay(t: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Local midnight `days` days on: by the calendar, since a day is 23 or 25 hours long when the clocks change. */
function addDays(t: number, days: number): number {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

/** Monday of the week containing `t`. */
function startOfWeek(t: number): number {
  const day = new Date(t).getDay();
  return addDays(t, -((day + 6) % 7));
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
 * All-day events are stored as UTC midnight to midnight: read in Perth
 * (UTC+8) the 28th's would run 08:00 on the 28th to 08:00 on the 29th and
 * show on both days. They're dates, not times, so take the UTC date as the
 * local date.
 */
function localDay(value: string | Date): number {
  const d = new Date(value);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime();
}

function toDayEvent(event: ExpoCalendarEvent): DayEvent {
  const allDay = !!event.allDay;
  return {
    id: event.id,
    title: event.title || '(No title)',
    start: allDay ? localDay(event.startDate) : new Date(event.startDate).getTime(),
    end: allDay ? localDay(event.endDate) : new Date(event.endDate).getTime(),
    allDay,
    location: event.location,
    event,
  };
}

/**
 * The same event often sits in several calendars (a public holiday in each
 * account's holiday calendar, an invite in two accounts): show it once.
 */
function dedupe(events: DayEvent[]): DayEvent[] {
  const seen = new Set<string>();
  return events.filter((e) => {
    const key = `${e.title.trim().toLowerCase()}|${e.start}|${e.end}|${e.allDay ? 1 : 0}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Calendar: the selected day big ("Monday / October 12") with an accent count
 * of its events, a week strip to pick a day (← → for other weeks), and that
 * day's events - tap one to open it in your calendar app. Reads the phone's
 * calendars on-device; nothing leaves the phone.
 */
function CalendarBody({ card, expanded, fullscreen, narrow, header }: WidgetBodyProps) {
  const data = card.data as CalendarData;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const today = startOfDay(now);
  const [selected, setSelected] = useState(today);
  // Past midnight, a card left on today moves on to the new today (the launcher stays open for days).
  const [shownToday, setShownToday] = useState(today);
  if (shownToday !== today) {
    setShownToday(today);
    if (selected === shownToday) setSelected(today);
  }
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
    if (calendars.length === 0) return [];
    const list = await listEvents(calendars, new Date(weekStart), new Date(addDays(weekStart, 7)));
    return dedupe(
      list
        .map(toDayEvent)
        .filter((e) => !(hideAllDay && e.allDay))
        .sort((a, b) => a.start - b.start),
    );
  }, [weekStart, hiddenKey, hideAllDay]);

  // Reload for the shown week, and each minute (new or changed events).
  useEffect(() => {
    if (!granted) return;
    // A slow answer for a week you've left must not replace the one showing.
    let cancelled = false;
    load()
      .then((next) => !cancelled && setEvents(next))
      .catch(() => !cancelled && setEvents([]));
    return () => {
      cancelled = true;
    };
  }, [granted, load, now]);

  // The assistant and the summary read the same events from a small cache: keep it fresh while the card is shown.
  useEffect(() => {
    if (granted) void refreshCalendarCache(hiddenKey ? hiddenKey.split(',') : [], hideAllDay);
  }, [granted, hiddenKey, hideAllDay, now]);

  const dayEvents = useMemo(
    () => events.filter((e) => e.start < addDays(selected, 1) && e.end > selected),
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
            haptics.step();
            void requestCalendarPermissions().then((p) => setGranted(p.granted));
          }}
        >
          <Text style={[styles.grantLabel, { color: colors.accentInk, fontFamily: fonts.semibold }]}>Show my calendar</Text>
        </PressableSurface>
        <Text style={[styles.note, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Leaf reads your calendars on the phone to show your events. Nothing is sent anywhere.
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

      {(expanded || fullscreen) && narrow ? (
        // Half width: seven day cells won't fit - step through the days instead.
        <View style={styles.dayStep}>
          <Pressable hitSlop={10} onPress={() => { haptics.step(); setSelected(addDays(selected, -1)); }}>
            <ArrowLeft size={20} color={colors.textMuted} />
          </Pressable>
          <Text style={[styles.dayStepLabel, { color: selected === today ? colors.accentText : colors.text, fontFamily: fonts.semibold }]}>
            {selected === today ? 'Today' : `${WEEKDAYS[date.getDay()].slice(0, 3)} ${date.getDate()}`}
          </Text>
          <Pressable hitSlop={10} onPress={() => { haptics.step(); setSelected(addDays(selected, 1)); }}>
            <ArrowRight size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : null}

      {(expanded || fullscreen) && !narrow ? (
        <View style={styles.week}>
          <Pressable hitSlop={8} onPress={() => setSelected(addDays(selected, -7))}>
            <ArrowLeft size={20} color={colors.textMuted} />
          </Pressable>
          {Array.from({ length: 7 }, (_, i) => {
            const day = addDays(weekStart, i);
            const d = new Date(day);
            const isSelected = day === selected;
            const hasEvents = events.some((e) => e.start < addDays(day, 1) && e.end > day);
            return (
              <Pressable
                key={day}
                onPress={() => {
                  haptics.step();
                  setSelected(day);
                }}
                style={styles.dayCell}
              >
                {isSelected ? <Surface material="inset" radius={12} style={StyleSheet.absoluteFill} /> : null}
                <Text
                  style={[
                    styles.dayName,
                    { color: isSelected ? colors.accentText : day === today ? colors.text : colors.textMuted, fontFamily: fonts.medium },
                  ]}
                >
                  {WEEKDAYS[d.getDay()].slice(0, 3)}
                </Text>
                <Text style={[styles.dayNumber, { color: isSelected ? colors.accentText : colors.text, fontFamily: fonts.semibold }]}>
                  {d.getDate()}
                </Text>
                <View style={[styles.dot, { backgroundColor: hasEvents ? colors.accent : 'transparent' }]} />
              </Pressable>
            );
          })}
          <Pressable hitSlop={8} onPress={() => setSelected(addDays(selected, 7))}>
            <ArrowRight size={20} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : null}

      {dayEvents.length === 0 ? (
        <Text style={[styles.none, { color: colors.textFaint, fontFamily: fonts.regular }]}>No events on this day.</Text>
      ) : (
        (expanded || fullscreen ? dayEvents : dayEvents.slice(0, 2)).map((e) => (
          <Pressable
            // Two runs of one repeating event (last night's and tonight's) share an id.
            key={`${e.id}-${e.start}`}
            onPress={() => void e.event.openInCalendar().catch(() => {})}
            style={({ pressed }) => [styles.event, narrow && styles.eventNarrow, { borderTopColor: colors.border }, pressed && styles.pressed]}
          >
            {narrow ? (
              <Text style={[styles.eventTime, { color: colors.accentText, fontFamily: fonts.medium }]} numberOfLines={1}>
                {e.allDay ? 'All day' : formatClock(e.start)}
              </Text>
            ) : null}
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
            {narrow ? null : (
              <Text style={[styles.eventTime, { color: colors.textMuted, fontFamily: fonts.medium }]}>
                {e.allDay ? 'All day' : `${formatClock(e.start)} – ${formatClock(e.end)}`}
              </Text>
            )}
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
    haptics.step();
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

/** How far ahead the pinned line looks for what's next. */
const PINNED_LOOKAHEAD_MS = 7 * DAY_MS;

function formatIn(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `in ${minutes}min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `in ${h}h ${m}min` : `in ${h}h`;
}

/** "now until 15:00", "in 25min · 14:30", "tomorrow 09:00", "Thu 09:00". */
function describeWhen(e: DayEvent, now: number): string {
  if (e.start <= now) return `now until ${formatClock(e.end)}`;
  const today = startOfDay(now);
  if (e.start < addDays(today, 1)) {
    return e.start - now <= 3 * 60 * 60_000 ? `${formatIn(e.start - now)}${GAP}${formatClock(e.start)}` : formatClock(e.start);
  }
  if (e.start < addDays(today, 2)) return `tomorrow ${formatClock(e.start)}`;
  return `${WEEKDAYS[new Date(e.start).getDay()].slice(0, 3)} ${formatClock(e.start)}`;
}

/**
 * Pinned: what's on now, or what's next in the coming week - "Standup: in
 * 25min · 14:30". All-day events are skipped (they'd always be "now"). Tap
 * it to open the event in your calendar app.
 */
function CalendarPinned({ card }: { card: RootCard }) {
  const data = card.data as CalendarData;
  const now = useNow();
  const [next, setNext] = useState<DayEvent | null | undefined>(undefined);
  const hiddenKey = (data.hiddenCalendarIds ?? []).join(',');

  // Looked up again each minute (useNow), so it moves on as events end.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        if (!(await getCalendarPermissions()).granted) return !cancelled && setNext(null);
        const hidden = new Set(hiddenKey.split(','));
        const calendars = (await getCalendars()).filter((c) => c.isVisible !== false && !hidden.has(c.id));
        if (calendars.length === 0) return !cancelled && setNext(null);
        const list = await listEvents(calendars, new Date(now), new Date(now + PINNED_LOOKAHEAD_MS));
        const upcoming = dedupe(
          list
            .filter((event) => !event.allDay)
            .map(toDayEvent)
            .filter((e) => e.end > now)
            .sort((a, b) => a.start - b.start),
        );
        if (!cancelled) setNext(upcoming[0] ?? null);
      } catch {
        if (!cancelled) setNext(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [now, hiddenKey]);

  const openCard = () => {
    useRootStore.getState().setFocusCard(card.id);
    useUiStore.getState().setCurrentPage(PageId.Root);
  };

  if (!next) {
    return <PinnedLine name="Calendar" info={next === undefined ? '…' : 'Nothing coming up this week'} fraction={null} onPress={openCard} />;
  }
  const ongoing = next.start <= now;
  return (
    <PinnedLine
      name={next.title}
      info={describeWhen(next, now)}
      // On now: the bottom edge shows how far through it is.
      fraction={ongoing ? (now - next.start) / Math.max(1, next.end - next.start) : null}
      onPress={() => void next.event.openInCalendar().catch(openCard)}
    />
  );
}

export const calendarWidget: WidgetDefinition = {
  type: 'calendar',
  half: true,
  name: 'Calendar',
  Icon: CalendarDays,
  // "October 12" - Ratio's big date title.
  title: () => {
    const d = new Date();
    return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  },
  Body: CalendarBody,
  Settings: CalendarSettings,
  Pinned: CalendarPinned,
  // Today's events, or what's next when today is clear (the date until the calendar has been read).
  summary: () => calendarSummary(),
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
  dayStep: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayStepLabel: {
    fontSize: 16,
  },
  eventNarrow: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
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
