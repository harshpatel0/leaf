import { Check, Pencil, Plus, X } from 'lucide-react-native';
import { ListChecks } from 'phosphor-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PageTabs } from '@/root/PageTabs';
import { SettingRow, SmallButton, TextSetting } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { Surface } from '@/ui/Surface';

interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

export interface TodoList {
  id: string;
  name: string;
  items: TodoItem[];
}

interface TodoData {
  /** Before lists: the one list. Read as list 1. */
  items?: TodoItem[];
  lists?: TodoList[];
  /** Index of the list showing. */
  list?: number;
}

const COLLAPSED_ITEMS = 3;
let nextId = 0;
/** Unique ids for tasks and lists (made in event handlers, never while rendering). */
const makeId = (prefix: string) => `${prefix}_${Date.now()}_${nextId++}`;

/** The card's lists - an old single list reads as list 1. */
export function todoLists(data: TodoData): TodoList[] {
  return data.lists && data.lists.length > 0 ? data.lists : [{ id: 'l0', name: '', items: data.items ?? [] }];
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

/** Checklists. Collapsed: how many are left and the first few; expanded: tick, remove, add, switch lists. */
function TodoBody({ card, expanded, header, update }: WidgetBodyProps) {
  const data = card.data as TodoData;
  const lists = todoLists(data);
  const index = currentIndex(data, lists);
  const list = lists[index];
  const items = list.items;
  const colors = useColors();
  const fonts = useFontFamily();
  const [draft, setDraft] = useState('');
  const left = items.filter((item) => !item.done);

  // Lists are always written whole (and the old single `items` dropped).
  const setList = (patch: Partial<TodoList>) =>
    update({ lists: lists.map((l, i) => (i === index ? { ...l, ...patch } : l)), items: undefined });
  const setItems = (next: TodoItem[]) => setList({ items: next });
  const add = () => {
    const text = draft.trim();
    if (!text) return;
    setItems([...items, { id: makeId('todo'), text, done: false }]);
    setDraft('');
  };

  const visible = expanded ? items : left.slice(0, COLLAPSED_ITEMS);

  return (
    <View style={styles.gap}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitle}>{header}</View>
        {items.length > 0 ? (
          <Surface material={left.length > 0 ? 'accent' : 'inset'} radius={13} style={styles.count}>
            <Text style={[styles.countText, { color: left.length > 0 ? colors.accentInk : colors.textMuted, fontFamily: fonts.bold }]}>
              {left.length}
            </Text>
          </Surface>
        ) : null}
      </View>

      {expanded || lists.length > 1 ? (
        <PageTabs
          noun="list"
          labels={lists.map(listLabel)}
          current={index}
          onSelect={(i) => update({ list: i })}
          onAdd={() => update({ lists: [...lists, { id: makeId('l'), name: '', items: [] }], list: lists.length, items: undefined })}
          onRemove={(i) => {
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
            onPress={() => setItems(items.map((i) => (i.id === item.id ? { ...i, done: !i.done } : i)))}
            hitSlop={8}
            style={[
              styles.check,
              item.done ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.textFaint },
            ]}
          >
            {item.done ? <Check size={13} color={colors.accentInk} strokeWidth={3} /> : null}
          </Pressable>
          <Text
            style={[
              styles.itemText,
              { color: item.done ? colors.textFaint : colors.text, fontFamily: fonts.regular },
              item.done && styles.done,
            ]}
            numberOfLines={expanded ? undefined : 1}
          >
            {item.text}
          </Text>
          {expanded ? (
            <Pressable onPress={() => setItems(items.filter((i) => i.id !== item.id))} hitSlop={8}>
              <X size={16} color={colors.textFaint} />
            </Pressable>
          ) : null}
        </View>
      ))}

      {!expanded && left.length > COLLAPSED_ITEMS ? (
        <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          {`+${left.length - COLLAPSED_ITEMS} more`}
        </Text>
      ) : null}
      {!expanded && items.length > 0 && left.length === 0 ? (
        <Text style={[styles.more, { color: colors.textFaint, fontFamily: fonts.regular }]}>All done</Text>
      ) : null}

      {expanded ? (
        <Surface material="inset" radius={22} style={styles.add}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={add}
            submitBehavior="submit"
            returnKeyType="done"
            placeholder="Add a task"
            placeholderTextColor={colors.textFaint}
            style={[styles.addInput, { color: colors.text, fontFamily: fonts.regular }]}
          />
          <Pressable onPress={add} hitSlop={8}>
            <Plus size={20} color={draft.trim() ? colors.text : colors.textFaint} />
          </Pressable>
        </Surface>
      ) : null}
    </View>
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
    return `${left.length} left · ${left[0].text}`;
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
  itemText: {
    flex: 1,
    fontSize: 15,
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
