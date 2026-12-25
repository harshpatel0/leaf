import { BellRing, Inbox, Plus, SquareCheck, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import type { WidgetBodyProps, WidgetDefinition } from '@/root/types';
import { pocketItems, sendReminder, sendTodo, withPocketItem, type PocketData, type PocketItem } from '@/root/widgets/pocket/model';
import { pickDate, pickDateTime } from '@/root/widgets/pocket/pickers';
import { dueLabel, whenLabel } from '@/root/widgets/TodoWidget';
import { PressableSurface, Surface } from '@/ui/Surface';
import { toast } from '@/ui/toast';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

const COLLAPSED_ITEMS = 3;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

type Choosing = { id: string; kind: 'remind' | 'todo' };

/** `hour`:00 on the day of `t`, or `days` days after it (by the calendar: a day isn't 24 hours when the clocks change). */
const atHour = (t: number, hour: number, days = 0) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, hour, 0, 0).getTime();
};

/** Written to the card as it is now, not as this render saw it (a share can land while the card is open). */
function writeItems(cardId: string, change: (items: PocketItem[]) => PocketItem[]) {
  const card = useRootStore.getState().cards.find((c) => c.id === cardId);
  if (!card) return;
  useRootStore.getState().updateCardData(cardId, { items: change(pocketItems(card.data as PocketData)) });
}

/** The Pocket: what you shared to Leaf, waiting. Collapsed: the latest few. Expanded: add one, and send each on to a reminder or To do. */
function PocketBody({ card, expanded, narrow, header }: WidgetBodyProps) {
  const items = pocketItems(card.data as PocketData);
  const colors = useColors();
  const fonts = useFontFamily();
  const now = useNow();
  const [draft, setDraft] = useState('');
  const [choosing, setChoosing] = useState<Choosing | null>(null);

  const shown = narrow ? COLLAPSED_ITEMS - 1 : COLLAPSED_ITEMS;
  const visible = expanded ? items : items.slice(0, shown);

  const add = () => {
    const text = draft.trim();
    if (!text) return;
    haptics.step();
    useRootStore.getState().updateCardData(card.id, withPocketItem(useRootStore.getState().cards.find((c) => c.id === card.id)?.data as PocketData, text));
    setDraft('');
  };
  const drop = (id: string) => writeItems(card.id, (all) => all.filter((i) => i.id !== id));

  // Set a reminder: the item leaves the pocket for the To do card's Reminders page, with an alarm at `at`.
  const remind = (item: PocketItem, at: number) => {
    if (at <= now) return toast('Pick a time that hasn’t passed yet', true);
    haptics.success();
    setChoosing(null);
    void sendReminder(item.text, at).then((rings) => {
      drop(item.id);
      if (rings) toast(`Reminder set for ${whenLabel(at, now)}`);
      else toast('It’s on your To do card, but it won’t ring: notifications are off for Leaf', true);
    });
  };
  // Add to To do: the item leaves the pocket for a task due on `day`.
  const todo = (item: PocketItem, day: number) => {
    haptics.success();
    setChoosing(null);
    sendTodo(item.text, day);
    drop(item.id);
    toast(`Added to To do, due ${dueLabel(day, now)}`);
  };

  const chipsFor = (item: PocketItem): { label: string; run: () => void; picker?: boolean }[] => {
    if (choosing?.kind === 'remind') {
      const tonight = atHour(now, 20) > now ? atHour(now, 20) : atHour(now, 20, 1);
      return [
        { label: 'In 1 hour', run: () => remind(item, now + HOUR_MS) },
        { label: 'Tonight', run: () => remind(item, tonight) },
        { label: 'Tomorrow 9am', run: () => remind(item, atHour(now, 9, 1)) },
        { label: 'Pick a time', run: () => pickDateTime(now + HOUR_MS, (at) => remind(item, at)), picker: true },
      ];
    }
    const today = atHour(now, 0);
    return [
      { label: 'Today', run: () => todo(item, today) },
      { label: 'Tomorrow', run: () => todo(item, atHour(now, 0, 1)) },
      { label: 'In a week', run: () => todo(item, atHour(now, 0, 7)) },
      { label: 'Pick a date', run: () => pickDate(now + DAY_MS, (day) => todo(item, day)), picker: true },
    ];
  };

  return (
    <View style={styles.gap}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitle}>{header}</View>
        {items.length > 0 ? (
          <Surface material="accent" radius={13} style={styles.count}>
            <Text style={[styles.countText, { color: colors.accentInk, fontFamily: fonts.bold }]}>{items.length}</Text>
          </Surface>
        ) : null}
      </View>

      {items.length === 0 ? (
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          Share something to Leaf from any app and it lands here, ready to become a reminder or a task.
        </Text>
      ) : null}

      {visible.map((item) => {
        const open = expanded && choosing?.id === item.id;
        return (
          <View key={item.id} style={styles.item}>
            <View style={styles.itemRow}>
              <Text style={[styles.itemText, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={expanded ? 6 : 1}>
                {item.text}
              </Text>
              {expanded ? (
                <Pressable onPress={() => drop(item.id)} hitSlop={8}>
                  <X size={16} color={colors.textFaint} />
                </Pressable>
              ) : null}
            </View>
            {expanded ? (
              <View style={styles.actions}>
                {(['remind', 'todo'] as const).map((kind) => {
                  const on = open && choosing?.kind === kind;
                  const Icon = kind === 'remind' ? BellRing : SquareCheck;
                  return (
                    <PressableSurface
                      key={kind}
                      material={on ? 'accent' : 'inset'}
                      radius={15}
                      style={styles.action}
                      onPress={() => {
                        haptics.step();
                        setChoosing(on ? null : { id: item.id, kind });
                      }}
                    >
                      <Icon size={14} color={on ? colors.accentInk : colors.accent} />
                      <Text style={[styles.chipLabel, { color: on ? colors.accentInk : colors.text, fontFamily: fonts.medium }]}>
                        {kind === 'remind' ? 'Remind me' : 'To do'}
                      </Text>
                    </PressableSurface>
                  );
                })}
              </View>
            ) : null}
            {open ? (
              <View style={styles.chips}>
                {chipsFor(item).map((chip) => (
                  <PressableSurface key={chip.label} material="inset" radius={15} style={styles.chip} onPress={chip.run}>
                    <Text style={[styles.chipLabel, { color: chip.picker ? colors.accent : colors.text, fontFamily: fonts.medium }]}>{chip.label}</Text>
                  </PressableSurface>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}

      {!expanded && items.length > shown ? (
        <Text style={[styles.hint, { color: colors.textFaint, fontFamily: fonts.regular }]}>{`+${items.length - shown} more`}</Text>
      ) : null}

      {expanded ? (
        <Surface material="inset" radius={22} style={styles.add}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={add}
            submitBehavior="submit"
            // The same for LeafDesk, whose text fields only know this one.
            blurOnSubmit={false}
            returnKeyType="done"
            placeholder="Put something in the pocket"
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

export const pocketWidget: WidgetDefinition = {
  type: 'pocket',
  half: true,
  name: 'Pocket',
  Icon: Inbox,
  title: () => 'Pocket',
  Body: PocketBody,
  summary: (card: RootCard) => {
    const items = pocketItems(card.data as PocketData);
    if (items.length === 0) return 'Nothing in your pocket';
    return `${items.length} saved${GAP}${items[0].text.split('\n')[0]}`;
  },
};

const styles = StyleSheet.create({
  gap: { gap: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  headerTitle: { flexShrink: 1 },
  count: { minWidth: 44, height: 26, borderRadius: 13, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 14 },
  hint: { fontSize: 13, lineHeight: 18 },
  item: { gap: 8 },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  itemText: { flex: 1, fontSize: 15, lineHeight: 21 },
  actions: { flexDirection: 'row', gap: 8 },
  action: { height: 30, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 30, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  chipLabel: { fontSize: 12.5 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 22, paddingHorizontal: 16, marginTop: 4 },
  addInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
});
