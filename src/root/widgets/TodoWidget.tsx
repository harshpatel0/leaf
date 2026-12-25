import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { BellRing, Check, Pencil, Plus, X } from 'lucide-react-native';
import { ListChecks } from 'phosphor-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { PageTabs } from '@/root/PageTabs';
import { SettingRow, SmallButton, TextSetting } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { uniqueIds } from '@/root/widgets/uniqueIds';
import { Bump, ScaleIn } from '@/ui/micro';
import { PressableSurface, Surface } from '@/ui/Surface';
import { formatClock, formatWeekdayDate } from '@/utils/formatTime';
import { haptics } from '@/utils/haptics';
import { cancelTimerAlarm, scheduleReminderAlarm } from '@/utils/timerAlarm';
import { GAP } from '@/utils/gap';

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  /** When it's due (epoch ms) - a task with a time rings as a notification then, even with Leaf closed (what Reminders used to be). */
  at?: number;
  /** The system alarm that rings it, if one is scheduled. */
  alarmId?: string | null;
  /** A due date with no time (start of that day, epoch ms): shown on the task, rings nothing. */
  due?: number;
}

export interface TodoList {
  id: string;
  name: string;
  items: TodoItem[];
}

export interface TodoData {
  /** Before lists: the one list. Read as list 1. */
  items?: TodoItem[];
  lists?: TodoList[];
  /** Index of the list showing. */
  list?: number;
}

const COLLAPSED_ITEMS = 3;
const MIN_MS = 60_000;
let nextId = 0;
/** Unique ids for tasks and lists (made in event handlers, never while rendering). */
export const makeId = (prefix: string) => `${prefix}_${Date.now()}_${nextId++}`;

/** The card's lists - an old single list reads as list 1. */
export function todoLists(data: TodoData): TodoList[] {
  return data.lists && data.lists.length > 0 ? uniqueIds(data.lists) : [{ id: 'l0', name: '', items: data.items ?? [] }];
}

function currentIndex(data: TodoData, lists: TodoList[]): number {
  return Math.min(Math.max(0, data.list ?? 0), lists.length - 1);
}

/** `text` added to the list showing - for the "todo …" command. */
export function withNewTask(data: TodoData, text: string): Partial<TodoData> {
  const lists = todoLists(data);
  const index = currentIndex(data, lists);
  const item: TodoItem = { id: makeId('todo'), text, done: false };
  return { lists: lists.map((l, i) => (i === index ? { ...l, items: [...l.items, item] } : l)), items: undefined };
}

function listLabel(list: TodoList, index: number): string {
  return list.name.trim() || `List ${index + 1}`;
}

/** "Today 14:30", "Tomorrow 09:00", "Wed 3 Oct 18:00". */
export function whenLabel(at: number, now: number): string {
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

const dayStart = (t: number) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** "Today", "Tomorrow", "Wed 3 Oct" - for a due date. */
export function dueLabel(due: number, now: number): string {
  const diff = Math.round((dayStart(due) - dayStart(now)) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return formatWeekdayDate(due);
}

/** A due date that has passed (the day before today or earlier). */
export const dueOverdue = (due: number, now: number) => dayStart(due) < dayStart(now);

/** Tomorrow at `hour`:00 local. */
function tomorrowAt(hour: number, now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, hour, 0, 0).getTime();
}

/** Tonight at 8 pm - or tomorrow's, once it's past. */
function tonightAt(now: number): number {
  const d = new Date(now);
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 20, 0, 0).getTime();
  return t > now ? t : tomorrowAt(20, now);
}

/** `item` added to `items`: a timed one goes before the first still-open task due later, so the timed ones stay soonest first. */
export function withItem(items: TodoItem[], item: TodoItem): TodoItem[] {
  if (item.at === undefined) return [...items, item];
  const at = item.at;
  const before = items.findIndex((i) => !i.done && i.at !== undefined && i.at > at);
  if (before < 0) return [...items, item];
  return [...items.slice(0, before), item, ...items.slice(before)];
}

/** The soonest open task with a time, if any. */
export function nextDue(items: TodoItem[]): TodoItem | null {
  let best: TodoItem | null = null;
  for (const item of items) if (!item.done && item.at !== undefined && (!best || item.at < (best.at ?? 0))) best = item;
  return best;
}

/** Cancels the system alarms of tasks that are going away. */
export function cancelAlarms(items: TodoItem[]) {
  for (const item of items) if (item.alarmId) void cancelTimerAlarm(item.alarmId);
}

/** Lists written to the card as it is now (not as it was when an alarm started scheduling). */
function writeFresh(cardId: string, change: (lists: TodoList[]) => TodoList[]) {
  const card = useRootStore.getState().cards.find((c) => c.id === cardId);
  if (!card) return;
  useRootStore.getState().updateCardData(cardId, { lists: change(todoLists(card.data as TodoData)), items: undefined });
}

/**
 * A task's new alarm has been scheduled, before it is written: if the task was deleted meanwhile, the alarm goes too; if a
 * second tap got there first, the alarm it set goes, so the task never rings twice.
 */
function settleAlarm(cardId: string, item: TodoItem, alarmId: string | null) {
  const card = useRootStore.getState().cards.find((c) => c.id === cardId);
  const current = card && todoLists(card.data as TodoData).flatMap((l) => l.items).find((i) => i.id === item.id);
  if (!current) void cancelTimerAlarm(alarmId);
  else if (current.alarmId !== item.alarmId) void cancelTimerAlarm(current.alarmId);
}

/** Ids of the timed tasks still to come that have no system alarm. */
function unscheduled(lists: TodoList[]): string {
  const now = Date.now();
  return lists
    .flatMap((l) => l.items)
    .filter((item) => !item.done && item.at !== undefined && !item.alarmId && item.at > now)
    .map((item) => item.id)
    .join(',');
}

/** Checklists, and tasks that ring at a time. Collapsed: how many are left and the first few; expanded: tick, remove, add (with a time if you like), switch lists. */
function TodoBody({ card, expanded, narrow, header, update }: WidgetBodyProps) {
  const data = card.data as TodoData;
  const lists = todoLists(data);
  const index = currentIndex(data, lists);
  const list = lists[index];
  const items = list.items;
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const [draft, setDraft] = useState('');
  const [when, setWhen] = useState<number | null>(null);
  const [timing, setTiming] = useState(false);
  const left = items.filter((item) => !item.done);

  // Alarms live with the system, not in the card: one that's missing for a future task (restored from a backup, or the
  // card came back after being deleted) is scheduled again here.
  const missingIds = unscheduled(lists);
  useEffect(() => {
    if (!missingIds) return;
    const wanted = new Set(missingIds.split(','));
    let cancelled = false;
    void (async () => {
      const ids = new Map<string, string | null>();
      for (const item of lists.flatMap((l) => l.items)) {
        if (wanted.has(item.id) && item.at !== undefined) ids.set(item.id, await scheduleReminderAlarm(item.at, item.text));
      }
      if (cancelled) {
        for (const id of ids.values()) void cancelTimerAlarm(id);
        return;
      }
      writeFresh(card.id, (all) => all.map((l) => ({ ...l, items: l.items.map((i) => (ids.has(i.id) ? { ...i, alarmId: ids.get(i.id) } : i)) })));
    })();
    return () => {
      cancelled = true;
    };
    // Only when the set of tasks without an alarm changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingIds]);

  // Lists are always written whole (and the old single `items` dropped).
  const setList = (patch: Partial<TodoList>) =>
    update({ lists: lists.map((l, i) => (i === index ? { ...l, ...patch } : l)), items: undefined });
  const setItems = (next: TodoItem[]) => setList({ items: next });
  const add = async () => {
    const text = draft.trim();
    if (!text) return;
    if (timing && when === null) return;
    const listId = list.id;
    const item: TodoItem = { id: makeId('todo'), text, done: false };
    // Cleared before the alarm is scheduled: a second tap while it is must not add the task twice.
    setDraft('');
    setWhen(null);
    if (timing && when !== null) {
      haptics.success();
      item.at = when;
      item.alarmId = await scheduleReminderAlarm(when, text);
    }
    writeFresh(card.id, (all) => all.map((l) => (l.id === listId ? { ...l, items: withItem(l.items, item) } : l)));
  };

  const toggle = (item: TodoItem) => {
    const done = !item.done;
    haptics.step();
    if (item.at === undefined) return setItems(items.map((i) => (i.id === item.id ? { ...i, done } : i)));
    void cancelTimerAlarm(item.alarmId);
    // (A time already past schedules nothing.)
    const alarm = done ? Promise.resolve(null) : scheduleReminderAlarm(item.at, item.text);
    const listId = list.id;
    void alarm.then((alarmId) => {
      settleAlarm(card.id, item, alarmId);
      writeFresh(card.id, (all) => all.map((l) => (l.id === listId ? { ...l, items: l.items.map((i) => (i.id === item.id ? { ...i, done, alarmId } : i)) } : l)));
    });
  };

  // Tap a task to edit its text in place; a timed task's alarm is set again with the new words.
  const rename = (item: TodoItem, raw: string) => {
    const text = raw.trim();
    if (!text || text === item.text) return;
    const listId = list.id;
    const patch = (alarmId?: string | null) =>
      writeFresh(card.id, (all) =>
        all.map((l) => (l.id === listId ? { ...l, items: l.items.map((i) => (i.id === item.id ? { ...i, text, ...(alarmId === undefined ? {} : { alarmId }) } : i)) } : l)),
      );
    if (item.at === undefined || item.done || item.at <= Date.now()) return patch();
    void cancelTimerAlarm(item.alarmId);
    void scheduleReminderAlarm(item.at, text).then((alarmId) => {
      settleAlarm(card.id, item, alarmId);
      patch(alarmId);
    });
  };

  const remove = (item: TodoItem) => {
    cancelAlarms([item]);
    setItems(items.filter((i) => i.id !== item.id));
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

  const chips: { label: string; at: number }[] = [
    { label: 'In 10 min', at: now + 10 * MIN_MS },
    { label: 'In 1 hour', at: now + 60 * MIN_MS },
    { label: 'Tonight', at: tonightAt(now) },
    { label: 'Tomorrow 9am', at: tomorrowAt(9, now) },
  ];
  const custom = when !== null && !chips.some((chip) => chip.at === when);

  // Half width: tasks wrap onto more lines, so fewer show closed.
  const shown = narrow ? COLLAPSED_ITEMS - 1 : COLLAPSED_ITEMS;
  const visible = expanded ? items : left.slice(0, shown);

  return (
    <View style={styles.gap}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitle}>{header}</View>
        {items.length > 0 ? (
          <Bump value={left.length}>
          <Surface material={left.length > 0 ? 'accent' : 'inset'} radius={13} style={styles.count}>
            <Text style={[styles.countText, { color: left.length > 0 ? colors.accentInk : colors.textMuted, fontFamily: fonts.bold }]}>
              {left.length}
            </Text>
          </Surface>
          </Bump>
        ) : null}
      </View>

      {expanded || lists.length > 1 ? (
        <PageTabs
          noun="list"
          labels={lists.map(listLabel)}
          current={index}
          onSelect={(i) => update({ list: i })}
          onAdd={() => update({ lists: [...lists, { id: makeId('l'), name: '', items: [] }], list: lists.length, items: undefined })}
          onRename={(i, name) => update({ lists: lists.map((l, at) => (at === i ? { ...l, name } : l)), items: undefined })}
          targets={() =>
            useRootStore
              .getState()
              .cards.filter((c) => c.type === 'todo' && c.id !== card.id)
              .map((c) => ({ id: c.id, label: String((c.data as { name?: string }).name ?? '').trim() || 'To do' }))
          }
          onSpinOff={(i, target) => {
            const moved = lists[i];
            const rest = lists.filter((_, at) => at !== i);
            update({ lists: rest, list: Math.min(index > i ? index - 1 : index, rest.length - 1), items: undefined });
            const store = useRootStore.getState();
            const other = target ? store.cards.find((c) => c.id === target) : null;
            if (!other) {
              store.addCard('todo', { lists: [moved], list: 0 });
              return;
            }
            const there = todoLists(other.data as TodoData);
            const blank = there.length === 1 && !there[0].name.trim() && there[0].items.length === 0;
            store.updateCardData(other.id, { lists: blank ? [moved] : [...there, moved], list: blank ? 0 : there.length, items: undefined });
          }}
          onRemove={(i) => {
            cancelAlarms(lists[i].items);
            // The only list: empty it (a card always has one).
            if (lists.length < 2) return update({ lists: [{ ...lists[0], name: '', items: [] }], list: 0, items: undefined });
            const next = lists.filter((_, at) => at !== i);
            update({ lists: next, list: Math.min(index > i ? index - 1 : index, next.length - 1), items: undefined });
          }}
        />
      ) : null}

      {/* Always there, collapsed or expanded: the list's name, tap to rename it. */}
      <ListName key={list.id} name={list.name} placeholder={lists.length > 1 ? listLabel(list, index) : 'To do'} onSave={(name) => setList({ name })} />

      {visible.map((item) => (
        <View key={item.id} style={styles.item}>
          <Pressable
            onPress={() => toggle(item)}
            hitSlop={8}
            style={[
              styles.check,
              item.done ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.textFaint },
            ]}
          >
            <ScaleIn on={item.done}>
              <Check size={13} color={colors.accentInk} strokeWidth={3} />
            </ScaleIn>
          </Pressable>
          <View style={styles.itemBody}>
            <ItemText item={item} expanded={expanded} onSave={(text) => rename(item, text)} />
            {item.at !== undefined ? (
              <Text style={[styles.when, { color: !item.done && item.at <= now ? colors.danger : colors.textFaint, fontFamily: fonts.medium }]}>
                {!item.done && item.at <= now ? `Was due ${whenLabel(item.at, now)}` : whenLabel(item.at, now)}
              </Text>
            ) : item.due !== undefined ? (
              <Text style={[styles.when, { color: !item.done && dueOverdue(item.due, now) ? colors.danger : colors.textFaint, fontFamily: fonts.medium }]}>
                {!item.done && dueOverdue(item.due, now) ? `Was due ${dueLabel(item.due, now)}` : `Due ${dueLabel(item.due, now)}`}
              </Text>
            ) : null}
          </View>
          {expanded ? (
            <Pressable onPress={() => remove(item)} hitSlop={8}>
              <X size={16} color={colors.textFaint} />
            </Pressable>
          ) : null}
        </View>
      ))}

      {!expanded && left.length > shown ? (
        <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          {`+${left.length - shown} more`}
        </Text>
      ) : null}
      {!expanded && items.length > 0 && left.length === 0 ? (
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
              // The same for LeafDesk, whose text fields only know this one.
              blurOnSubmit={false}
              returnKeyType="done"
              placeholder="Add a task"
              placeholderTextColor={colors.textFaint}
              style={[styles.addInput, { color: colors.text, fontFamily: fonts.regular }]}
            />
            <Pressable
              onPress={() => {
                haptics.step();
                setTiming(!timing);
                if (timing) setWhen(null);
              }}
              hitSlop={8}
            >
              <BellRing size={19} color={timing ? colors.accent : colors.textFaint} />
            </Pressable>
            <Pressable onPress={() => void add()} hitSlop={8}>
              <Plus size={20} color={draft.trim() && (!timing || when !== null) ? colors.text : colors.textFaint} />
            </Pressable>
          </Surface>
          {timing ? (
            <>
              <View style={styles.chips}>
                {chips.map((chip) => (
                  <PressableSurface key={chip.label} material={when === chip.at ? 'accent' : 'inset'} radius={15} style={styles.chip} onPress={() => setWhen(chip.at)}>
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
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** A task's words: tap to edit them in place; saved when you're done typing (an empty one keeps what was there). */
function ItemText({ item, expanded, onSave }: { item: TodoItem; expanded: boolean; onSave: (text: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(item.text);
  const [editing, setEditing] = useState(false);
  const finish = () => {
    setEditing(false);
    onSave(text);
  };
  if (editing) {
    return (
      <TextInput
        value={text}
        onChangeText={setText}
        onBlur={finish}
        onSubmitEditing={finish}
        autoFocus
        multiline={false}
        returnKeyType="done"
        style={[styles.itemText, styles.itemInput, { color: colors.text, fontFamily: fonts.regular }]}
      />
    );
  }
  return (
    <Pressable
      onPress={() => {
        haptics.step();
        setText(item.text);
        setEditing(true);
      }}
    >
      <Text
        style={[styles.itemText, { color: item.done ? colors.textFaint : colors.text, fontFamily: fonts.regular }, item.done && styles.done]}
        numberOfLines={expanded ? undefined : 1}
      >
        {item.text}
      </Text>
    </Pressable>
  );
}

/** The list's name in medium bold with a pencil: tap it to rename in place; saved when you're done typing. */
function ListName({ name, placeholder, onSave }: { name: string; placeholder: string; onSave: (name: string) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(name);
  const [editing, setEditing] = useState(false);
  const finish = () => {
    setEditing(false);
    if (text.trim() !== name) onSave(text.trim());
  };
  if (editing) {
    return (
      <TextInput
        value={text}
        onChangeText={setText}
        onBlur={finish}
        onSubmitEditing={finish}
        autoFocus
        selectTextOnFocus
        returnKeyType="done"
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        style={[styles.listName, { color: colors.text, fontFamily: fonts.bold }]}
      />
    );
  }
  return (
    <Pressable onPress={() => setEditing(true)} hitSlop={8} style={styles.nameRow}>
      <Text style={[styles.listName, { color: name.trim() ? colors.text : colors.textMuted, fontFamily: fonts.bold }]} numberOfLines={1}>
        {name.trim() || placeholder}
      </Text>
      <Pencil size={15} color={colors.textMuted} />
    </Pressable>
  );
}

function TodoSettings({ card, update }: WidgetSettingsProps) {
  const data = card.data as TodoData;
  const lists = todoLists(data);
  const index = currentIndex(data, lists);
  const items = lists[index].items;
  const colors = useColors();
  const fonts = useFontFamily();
  const doneCount = items.filter((item) => item.done).length;
  const list = lists[index];
  return (
    <>
      {/* The list showing - switch lists on the card to rename another. Keyed so the field follows the list. */}
      <TextSetting
        key={list.id}
        label={lists.length > 1 ? `Rename ${listLabel(list, index)}` : 'Rename list'}
        value={list.name}
        placeholder={lists.length > 1 ? listLabel(list, index) : 'To do'}
        capitalize
        width={170}
        onSave={(name) => update({ lists: lists.map((l, i) => (i === index ? { ...l, name } : l)), items: undefined })}
      />
      <SettingRow label="Clear completed">
        <SmallButton
          disabled={doneCount === 0}
          onPress={() =>
            update({
              lists: lists.map((l, i) => (i === index ? { ...l, items: l.items.filter((item) => !item.done) } : l)),
              items: undefined,
            })
          }
        >
          <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>
            {doneCount > 0 ? `Clear ${doneCount}` : 'Nothing done'}
          </Text>
        </SmallButton>
      </SettingRow>
    </>
  );
}

export const todoWidget: WidgetDefinition = {
  type: 'todo',
  half: true,
  name: 'To do',
  Icon: ListChecks,
  title: () => 'To do',
  Body: TodoBody,
  Settings: TodoSettings,
  summary: (card: RootCard) => {
    const data = card.data as TodoData;
    const lists = todoLists(data);
    const items = lists[currentIndex(data, lists)].items;
    const left = items.filter((item) => !item.done);
    if (items.length === 0) return 'No tasks';
    if (left.length === 0) return 'All done';
    const due = nextDue(left);
    if (due && due.at !== undefined) return `${left.length} left${GAP}${due.text}${GAP}${whenLabel(due.at, Date.now())}`;
    return `${left.length} left${GAP}${left[0].text}`;
  },
  // Their alarms go with the card; they're set again if it comes back.
  onRemove: (card: RootCard) => cancelAlarms(todoLists(card.data as TodoData).flatMap((l) => l.items)),
  archive: (data) => ({
    ...data,
    lists: todoLists(data as TodoData).map((l) => ({ ...l, items: l.items.map((i) => (i.alarmId ? { ...i, alarmId: null } : i)) })),
    items: undefined,
  }),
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
    minHeight: 28,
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
  itemInput: {
    paddingVertical: 0,
  },
  when: {
    fontSize: 12,
    marginTop: 1,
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
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
  },
  listName: {
    fontSize: 18,
    paddingVertical: 2,
    flexShrink: 1,
  },
  buttonLabel: {
    fontSize: 13,
  },
});
