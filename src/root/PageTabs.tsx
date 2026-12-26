import { ChevronLeft, CopyPlus, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useCardGesture, useCardHoldGuard } from '@/root/CardGestureContext';
import { plainTitle } from '@/root/widgets/notes/markdown';
import { ChipScroll } from '@/ui/ChipScroll';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface, Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { rightClick } from '@/utils/rightClick';

// Shorter than the card's own hold, so a tab's menu is always the first to open.
const HOLD_MS = 350;

/** Where a held page can be sent: a card of the same kind. */
interface SpinOffTarget {
  id: string;
  label: string;
}

/** One more row in a held page's menu. With `choices`, tapping it opens them in place (with a way back) instead of running. */
export interface MenuAction {
  label: string;
  icon: React.ReactNode;
  onPress?: () => void;
  choices?: { label: string; onPress: () => void }[];
  disabled?: boolean;
}

/**
 * Pages inside one card (note pages, to do lists): a chip per page, the
 * current one in the accent, + for a new one, and a bin that deletes the one
 * showing (asks first); deleting the only page empties it instead. Holding a
 * chip opens its menu: rename, delete, or spin it off to a card of its own (or
 * onto another card of the same kind) - when the card passes `onRename` /
 * `onSpinOff`.
 */
export function PageTabs({
  labels,
  current,
  onSelect,
  onAdd,
  onRemove,
  noun,
  onRename,
  onSpinOff,
  targets,
  actions,
}: {
  labels: string[];
  current: number;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  /** "page", "list" - for the delete prompt. */
  noun: string;
  onRename?: (index: number, name: string) => void;
  /** `target` is another card's id, or null for a new card. */
  onSpinOff?: (index: number, target: string | null) => void;
  /** Other cards of this kind a page could go to (asked when the menu opens). */
  targets?: () => SpinOffTarget[];
  /** Extra rows in the held page's menu (above delete): exports, say. Asked when the menu opens, with the held page's index. */
  actions?: (index: number) => MenuAction[];
}) {
  const colors = useColors();
  const [menu, setMenu] = useState<number | null>(null);
  const confirmRemove = (index: number) => {
    haptics.success();
    const only = labels.length < 2;
    Alert.alert(only ? `Clear this ${noun}?` : `Delete this ${noun}?`, `“${labels[index]}” will be gone for good.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: only ? 'Clear' : 'Delete', style: 'destructive', onPress: () => onRemove(index) },
    ]);
  };
  return (
    <>
    <ChipScroll contentContainerStyle={styles.row}>
      {labels.map((label, index) => {
        const selected = index === current;
        return (
          <PageChip
            key={`${index}:${label}`}
            label={label}
            selected={selected}
            onPress={() => {
              if (selected) return;
              haptics.step();
              onSelect(index);
            }}
            onHold={
              onRename || onSpinOff || actions
                ? () => {
                    haptics.grow();
                    setMenu(index);
                  }
                : undefined
            }
          />
        );
      })}
      <PressableSurface
        material="inset"
        radius={15}
        style={styles.add}
        onPress={() => {
          haptics.step();
          onAdd();
        }}
      >
        <Plus size={16} color={colors.text} />
      </PressableSurface>
      <PressableSurface material="inset" radius={15} style={styles.add} onPress={() => confirmRemove(current)}>
        <Trash2 size={15} color={colors.textMuted} />
      </PressableSurface>
    </ChipScroll>
      <PageMenu
        // Keyed so the rename field starts from the held page's name.
        key={menu ?? -1}
        label={menu === null ? '' : (labels[menu] ?? '')}
        noun={noun}
        only={labels.length < 2}
        visible={menu !== null}
        targets={menu !== null && targets ? targets() : []}
        actions={menu !== null && actions ? actions(menu) : undefined}
        onClose={() => setMenu(null)}
        onRename={onRename && menu !== null ? (name) => onRename(menu, name) : undefined}
        onDelete={() => menu !== null && confirmRemove(menu)}
        onSpinOff={onSpinOff && menu !== null ? (target) => onSpinOff(menu, target) : undefined}
      />
    </>
  );
}

/**
 * Holding what it wraps is a gesture of its own that holds the card's hold back - otherwise holding a tab would also open
 * the card's actions. Used by every tab with a menu (page tabs here).
 */
/** Marks the card's hold guard with the time (a module-level worklet, so the gesture callbacks stay free of impure calls). */
function stamp(guard: { value: number } | null | undefined) {
  'worklet';
  if (guard) guard.value = Date.now();
}

export function Holdable({ onHold, children }: { onHold?: () => void; children: React.ReactElement }) {
  const cardSwipe = useCardGesture();
  const guard = useCardHoldGuard();
  // Every signal this gesture gives stamps the claim (not just the touch landing): the card's hold can't beat a tab by missing one.
  let hold = Gesture.LongPress()
    .minDuration(HOLD_MS)
    .enabled(onHold !== undefined)
    .onBegin(() => {
      stamp(guard);
    })
    .onTouchesDown(() => {
      stamp(guard);
    })
    .onStart(() => {
      stamp(guard);
      if (onHold) runOnJS(onHold)();
    });
  // A sideways drag on a tab still scrolls the tabs rather than swiping the card.
  if (cardSwipe) hold = hold.blocksExternalGesture(cardSwipe);
  return <GestureDetector gesture={hold}>{children}</GestureDetector>;
}

function PageChip({ label, selected, onPress, onHold }: { label: string; selected: boolean; onPress: () => void; onHold?: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Holdable onHold={onHold}>
      <PressableSurface material={selected ? 'accent' : 'inset'} radius={15} style={styles.chip} onPress={onPress} {...rightClick(onHold)}>
        <Text style={[styles.label, { color: selected ? colors.accentInk : colors.text, fontFamily: selected ? fonts.semibold : fonts.medium }]} numberOfLines={1}>
          {label}
        </Text>
      </PressableSurface>
    </Holdable>
  );
}

/** The held page's menu: its name (edit it), spin off, delete. */
export function PageMenu({
  label,
  noun,
  only,
  visible,
  targets,
  actions,
  onClose,
  onRename,
  onDelete,
  onSpinOff,
}: {
  label: string;
  noun: string;
  only: boolean;
  visible: boolean;
  targets: SpinOffTarget[];
  actions?: MenuAction[];
  onClose: () => void;
  onRename?: (name: string) => void;
  onDelete: () => void;
  onSpinOff?: (target: string | null) => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [name, setName] = useState(label);
  // An action with choices (PDF font) swaps the menu for them until you go back.
  const [open, setOpen] = useState<MenuAction | null>(null);
  const save = () => {
    const next = name.trim();
    if (next && next !== label) onRename?.(next);
  };
  const close = () => {
    save();
    setOpen(null);
    onClose();
  };
  const row = (icon: React.ReactNode, text: string, onPress: () => void, danger = false, disabled = false) => (
    <Pressable
      key={text}
      disabled={disabled}
      onPress={() => {
        haptics.step();
        onPress();
      }}
      style={({ pressed }) => [styles.menuRow, disabled && styles.menuRowOff, pressed && !disabled && { backgroundColor: colors.tilePressed }]}
    >
      {icon}
      <Text style={[styles.menuText, { color: danger ? colors.danger : disabled ? colors.textFaint : colors.text, fontFamily: fonts.medium }]} numberOfLines={1}>
        {text}
      </Text>
    </Pressable>
  );
  return (
    <Sheet visible={visible} onClose={close} title={open ? open.label : label}>
      <View style={styles.menu}>
        {open ? (
          <>
            {row(<ChevronLeft size={18} color={colors.textMuted} />, 'Back', () => setOpen(null))}
            {open.choices?.map((choice) =>
              row(<View style={styles.choiceDot} />, choice.label, () => {
                close();
                choice.onPress();
              }),
            )}
          </>
        ) : null}
        {open ? null : onRename ? (
          <Surface material="inset" radius={22} style={styles.rename}>
            <Pencil size={16} color={colors.textMuted} />
            <TextInput
              value={name}
              onChangeText={setName}
              onSubmitEditing={close}
              returnKeyType="done"
              placeholder={`Rename this ${noun}`}
              placeholderTextColor={colors.textFaint}
              style={[styles.renameInput, { color: colors.text, fontFamily: fonts.regular }]}
            />
          </Surface>
        ) : null}
        {open
          ? null
          : (actions ?? []).map((action) =>
              row(
                action.icon,
                action.label,
                () => {
                  if (action.choices) return setOpen(action);
                  close();
                  action.onPress?.();
                },
                false,
                action.disabled,
              ),
            )}
        {open ? null : onSpinOff
          ? [
              // Greyed out while it's the only one: there'd be nothing left on this card.
              row(<CopyPlus size={18} color={only ? colors.textFaint : colors.text} />, `Spin off to a new card`, () => {
                onClose();
                onSpinOff(null);
              }, false, only),
              ...(only
                ? []
                : targets.map((target) =>
                    row(<CopyPlus size={18} color={colors.textMuted} />, `Move to ${target.label}`, () => {
                      onClose();
                      onSpinOff(target.id);
                    }),
                  )),
            ]
          : null}
        {open ? null : row(<Trash2 size={18} color={colors.danger} />, only ? `Clear this ${noun}` : `Delete this ${noun}`, () => {
          onClose();
          onDelete();
        }, true)}
      </View>
    </Sheet>
  );
}

/** A page's chip label: its first line, or "Page 2" when it's empty. */
export function pageLabel(text: string, index: number, fallback: string): string {
  // A first line that's a heading ("# Plans") labels the page "Plans", not "# Plans".
  const first = plainTitle(text, '');
  if (!first) return `${fallback} ${index + 1}`;
  return first.length > 18 ? `${first.slice(0, 17)}…` : first;
}

const styles = StyleSheet.create({
  row: {
    gap: 6,
  },
  chip: {
    height: 30,
    maxWidth: 160,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  add: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 13,
  },
  menu: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 2,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderRadius: 14,
  },
  menuRowOff: {
    opacity: 0.45,
  },
  choiceDot: {
    width: 18,
    height: 18,
  },
  menuText: {
    flex: 1,
    fontSize: 16,
  },
  rename: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 48,
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  renameInput: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 0,
  },
});
