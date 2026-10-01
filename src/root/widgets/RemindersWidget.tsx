import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { BellRing, Check, Plus, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatClock, formatWeekdayDate } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';
import { cancelTimerAlarm, scheduleReminderAlarm } from '@/utils/timerAlarm';

interface Reminder {
  id: string;
  text: string;
  /** When it's due (epoch ms). */
  at: number;
  done: boolean;
  /** The system alarm that rings it, if one is scheduled. */
  alarmId?: string | null;
}

interface RemindersData {
  items?: Reminder[];
}

const MIN_MS = 60_000;
const COLLAPSED_ITEMS = 3;
let nextId = 0;
const makeId = () => `rem_${Date.now()}_${nextId++}`;

/** Soonest first among those still to do; done ones sink to the bottom. */
function ordered(items: Reminder[]): Reminder[] {
  return [...items].sort((a, b) => Number(a.done) - Number(b.done) || a.at - b.at);
}

/** "Today 14:30", "Tomorrow 09:00", "Wed 3 Oct 18:00". */
function whenLabel(at: number, now: number): string {
  const day = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const diff = Math.round((day(at) - day(now)) / 86_400_000);
  const time = formatClock(at);
  if (diff === 0) return `Today ${time}`;
  if (diff === 1) return `Tomorrow ${time}`;
  return `${formatWeekdayDate(at)} ${time}`;
}

/** Tomorrow at `hour`:00 local. */
function tomorrowAt(hour: number, now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, hour, 0, 0).getTime();
}

/** Tonight at 8 pm - or tomorrow's, once it's past. */
function tonightAt(now: number): number {
  const d = new Date(now);
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 20, 0, 0).getTime();
  return t > now ? t : t + 86_400_000;
}

/** Ids of the reminders still to come that have no system alarm. */
function unscheduled(items: Reminder[]): string {
  const now = Date.now();
  return items
    .filter((item) => !item.done && !item.alarmId && item.at > now)
    .map((item) => item.id)
    .join(',');
}

/**
 * Reminders: a thing to remember and when. Each rings as a system notification at its time, even
 * with Leaf closed. Collapsed: the next few; open: all of them, tick them off, add one.
 */
function RemindersBody({ card, expanded, header, update }: WidgetBodyProps) {
  const data = card.data as RemindersData;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const items = ordered(data.items ?? []);
  const pending = items.filter((item) => !item.done);
  const [draft, setDraft] = useState('');
  const [when, setWhen] = useState<number | null>(null);

  // Alarms live with the system, not in the card: one that's missing for a future reminder (restored from a
  // backup, or the card came back after being deleted) is scheduled again here.
  const missingIds = unscheduled(data.items ?? []);
  useEffect(() => {
    if (!missingIds) return;
    const wanted = new Set(missingIds.split(','));
    let cancelled = false;
    void (async () => {
      const ids = new Map<string, string | null>();
      for (const item of data.items ?? []) {
        if (wanted.has(item.id)) ids.set(item.id, await scheduleReminderAlarm(item.at, item.text));
      }
      if (cancelled) {
        for (const id of ids.values()) void cancelTimerAlarm(id);
        return;
      }
      update({ items: (data.items ?? []).map((item) => (ids.has(item.id) ? { ...item, alarmId: ids.get(item.id) } : item)) });
    })();
    return () => {
      cancelled = true;
    };
    // Only when the set of reminders without an alarm changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingIds]);

  const add = async () => {
    const text = draft.trim();
    if (!text || when === null) return;
    haptics.confirm();
    const alarmId = await scheduleReminderAlarm(when, text);
    update({ items: [...(data.items ?? []), { id: makeId(), text, at: when, done: false, alarmId }] });
    setDraft('');
    setWhen(null);
  };

  const pickCustom = () => {
    const start = new Date(when ?? now + 60 * MIN_MS);
    DateTimePickerAndroid.open({
      value: start,
      mode: 'date',
      onValueChange: (_event, date) => {
        const withDate = new Date(date);
        withDate.setHours(start.getHours(), start.getMinutes(), 0, 0);
        // Then the time of day.
        setTimeout(
          () =>
            DateTimePickerAndroid.open({
              value: withDate,
              mode: 'time',
              onValueChange: (_e, time) => {
                const picked = new Date(withDate);
                picked.setHours(time.getHours(), time.getMinutes(), 0, 0);
                setWhen(picked.getTime());
              },
            }),
          0,
        );
      },
    });
  };

  const setDone = (item: Reminder, done: boolean) => {
    haptics.select();
    void cancelTimerAlarm(item.alarmId);
    // (A time already past schedules nothing.)
    const alarm = done ? Promise.resolve(null) : scheduleReminderAlarm(item.at, item.text);
    void alarm.then((alarmId) => update({ items: (data.items ?? []).map((i) => (i.id === item.id ? { ...i, done, alarmId } : i)) }));
  };

  const remove = (item: Reminder) => {
    void cancelTimerAlarm(item.alarmId);
    update({ items: (data.items ?? []).filter((i) => i.id !== item.id) });
  };

  const shown = expanded ? items : pending.slice(0, COLLAPSED_ITEMS);
  const chips: { label: string; at: number }[] = [
    { label: 'In 10 min', at: now + 10 * MIN_MS },
    { label: 'In 1 hour', at: now + 60 * MIN_MS },
    { label: 'Tonight', at: tonightAt(now) },
    { label: 'Tomorrow 9am', at: tomorrowAt(9, now) },
  ];
  const custom = when !== null && !chips.some((chip) => chip.at === when);

  return (
    <View style={styles.gap}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitle}>{header}</View>
        {pending.length > 0 ? (
          <Surface material="accent" radius={13} style={styles.count}>
            <Text style={[styles.countText, { color: colors.accentInk, fontFamily: fonts.bold }]}>{pending.length}</Text>
          </Surface>
        ) : null}
      </View>

      {shown.map((item) => {
        const overdue = !item.done && item.at <= now;
        return (
          <View key={item.id} style={styles.item}>
            <Pressable
              onPress={() => setDone(item, !item.done)}
              hitSlop={8}
              style={[styles.check, item.done ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.textFaint }]}
            >
              {item.done ? <Check size={13} color={colors.accentInk} strokeWidth={3} /> : null}
            </Pressable>
            <View style={styles.itemBody}>
              <Text
                style={[styles.itemText, { color: item.done ? colors.textFaint : colors.text, fontFamily: fonts.regular }, item.done && styles.done]}
                numberOfLines={expanded ? undefined : 1}
              >
                {item.text}
              </Text>
              <Text style={[styles.when, { color: overdue ? colors.danger : colors.textFaint, fontFamily: fonts.medium }]}>
                {overdue ? `Was due ${whenLabel(item.at, now)}` : whenLabel(item.at, now)}
              </Text>
            </View>
            {expanded ? (
              <Pressable onPress={() => remove(item)} hitSlop={8}>
                <X size={16} color={colors.textFaint} />
              </Pressable>
            ) : null}
          </View>
        );
      })}

      {!expanded && pending.length > COLLAPSED_ITEMS ? (
        <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.regular }]}>{`+${pending.length - COLLAPSED_ITEMS} more`}</Text>
      ) : null}
      {!expanded && items.length === 0 ? (
        <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.regular }]}>Nothing to remember - open to add one</Text>
      ) : null}
      {!expanded && items.length > 0 && pending.length === 0 ? (
        <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.regular }]}>All done</Text>
      ) : null}

      {expanded ? (
        <View style={styles.gap}>
          <Surface material="inset" radius={22} style={styles.add}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={() => void add()}
              submitBehavior="submit"
              returnKeyType="done"
              placeholder="Remind me to..."
              placeholderTextColor={colors.textFaint}
              style={[styles.addInput, { color: colors.text, fontFamily: fonts.regular }]}
            />
            <Pressable onPress={() => void add()} hitSlop={8}>
              <Plus size={20} color={draft.trim() && when !== null ? colors.text : colors.textFaint} />
            </Pressable>
          </Surface>
          <View style={styles.chips}>
            {chips.map((chip) => (
              <PressableSurface
                key={chip.label}
                material={when === chip.at ? 'accent' : 'inset'}
                radius={15}
                style={styles.chip}
                onPress={() => setWhen(chip.at)}
              >
                <Text style={[styles.chipLabel, { color: when === chip.at ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>{chip.label}</Text>
              </PressableSurface>
            ))}
            <PressableSurface material={custom ? 'accent' : 'inset'} radius={15} style={styles.chip} onPress={pickCustom}>
              <Text style={[styles.chipLabel, { color: custom ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                {custom && when !== null ? whenLabel(when, now) : 'Pick a time'}
              </Text>
            </PressableSurface>
          </View>
          {draft.trim() && when === null ? (
            <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.regular }]}>Choose when to be reminded</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function RemindersSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as RemindersData;
  const colors = useColors();
  const fonts = useFontFamily();
  const doneCount = (data.items ?? []).filter((item) => item.done).length;
  return (
    <SettingRow label="Clear completed">
      <SmallButton disabled={doneCount === 0} onPress={() => update({ items: (data.items ?? []).filter((item) => !item.done) })}>
        <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>
          {doneCount > 0 ? `Clear ${doneCount}` : 'Nothing done'}
        </Text>
      </SmallButton>
    </SettingRow>
  );
}

export const remindersWidget: WidgetDefinition = {
  type: 'reminders',
  name: 'Reminders',
  Icon: BellRing,
  title: () => 'Reminders',
  Body: RemindersBody,
  Settings: RemindersSettings,
  // Their alarms go with the card; they're set again if it comes back.
  onRemove: (card: RootCard) => {
    for (const item of (card.data as RemindersData).items ?? []) void cancelTimerAlarm(item.alarmId);
  },
  archive: (data) => ({ ...data, items: ((data as RemindersData).items ?? []).map((item) => ({ ...item, alarmId: null })) }),
  summary: (card: RootCard) => {
    const next = ordered((card.data as RemindersData).items ?? []).find((item) => !item.done);
    if (!next) return 'Nothing to remember';
    return `${next.text} · ${whenLabel(next.at, Date.now())}`;
  },
};

const styles = StyleSheet.create({
  gap: {
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitle: {
    flexShrink: 1,
  },
  count: {
    minWidth: 44,
    height: 26,
    borderRadius: 13,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    fontSize: 14,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 36,
  },
  check: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemBody: {
    flex: 1,
  },
  itemText: {
    fontSize: 15,
  },
  when: {
    fontSize: 12,
    marginTop: 1,
  },
  done: {
    textDecorationLine: 'line-through',
  },
  more: {
    fontSize: 13,
    paddingLeft: 32,
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  addInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    height: 30,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipLabel: {
    fontSize: 12.5,
  },
  buttonLabel: {
    fontSize: 13,
  },
});
