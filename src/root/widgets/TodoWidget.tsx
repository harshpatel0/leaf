import { Check, Plus, X } from 'lucide-react-native';
import { ListChecks } from 'phosphor-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SettingRow, SmallButton } from '@/root/settingsParts';
import type { WidgetBodyProps, WidgetDefinition, WidgetSettingsProps } from '@/root/types';
import { Surface } from '@/ui/Surface';

interface TodoItem {
  id: string;
  text: string;
  done: boolean;
}

interface TodoData {
  items?: TodoItem[];
}

const COLLAPSED_ITEMS = 3;
let nextId = 0;

/** A checklist. Collapsed: how many are left and the first few; expanded: tick, remove, add. */
function TodoBody({ card, expanded, header, update }: WidgetBodyProps) {
  const items = (card.data as TodoData).items ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const [draft, setDraft] = useState('');
  const left = items.filter((item) => !item.done);

  const setItems = (next: TodoItem[]) => update({ items: next });
  const add = () => {
    const text = draft.trim();
    if (!text) return;
    setItems([...items, { id: `todo_${Date.now()}_${nextId++}`, text, done: false }]);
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

function TodoSettings({ card, update }: WidgetSettingsProps) {
  const items = (card.data as TodoData).items ?? [];
  const colors = useColors();
  const fonts = useFontFamily();
  const doneCount = items.filter((item) => item.done).length;
  return (
    <SettingRow label="Clear completed">
      <SmallButton disabled={doneCount === 0} onPress={() => update({ items: items.filter((item) => !item.done) })}>
        <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>
          {doneCount > 0 ? `Clear ${doneCount}` : 'Nothing done'}
        </Text>
      </SmallButton>
    </SettingRow>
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
    const items = (card.data as TodoData).items ?? [];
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
  buttonLabel: {
    fontSize: 13,
  },
});
