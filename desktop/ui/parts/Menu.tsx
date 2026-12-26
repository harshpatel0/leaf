import { Check, type LucideIcon } from 'lucide-react-native';
import { useEffect } from 'react';
import { Image, Pressable, StyleSheet, Text, useWindowDimensions, View, type TextStyle } from 'react-native';
import { create } from 'zustand';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

import { box, Over } from './Moving';
import type { Mouse } from './mouse';

/** One that names an app, with its icon before the name. */
export interface AppLabel {
  before: string;
  /** Where the window can show it from. */
  icon?: string;
  name: string;
  after?: string;
}

export interface MenuItem {
  label: string | AppLabel;
  Icon?: LucideIcon;
  onPress: () => void;
  /** It can't easily be undone. */
  danger?: boolean;
  /** The one in use. */
  chosen?: boolean;
}

const useMenu = create<{ at: { x: number; y: number }; items: MenuItem[] }>()(() => ({ at: { x: 0, y: 0 }, items: [] }));

const close = () => useMenu.setState({ items: [] });

/** Opens a menu where you clicked. */
export function openMenu(event: Mouse, items: MenuItem[]): void {
  event.preventDefault();
  event.stopPropagation();
  const { clientX: x, clientY: y } = event.nativeEvent;
  useMenu.setState({ at: { x, y }, items });
}

const ROW = 38;
const PAD = 6;
const WIDTH = 230;
/** With an app named in it. */
const WIDE = 380;

const inWords = (label: MenuItem['label']) => (typeof label === 'string' ? label : [label.before, label.name, label.after].filter(Boolean).join(' '));

/** Mounted once, in App. */
export function MenuHost() {
  const { at, items } = useMenu();
  const { width, height } = useWindowDimensions();
  const colors = useColors();
  const fonts = useFontFamily();
  const open = items.length > 0;
  useEffect(() => {
    if (!open) return;
    const press = (event: KeyboardEvent) => event.key === 'Escape' && close();
    // Before a field gets it, which would keep it.
    window.addEventListener('keydown', press, true);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('blur', close);
    };
  }, [open]);
  if (!open) return null;
  const wide = Math.min(items.some(({ label }) => typeof label !== 'string') ? WIDE : WIDTH, width - 16);
  const tall = items.length * ROW + PAD * 2;
  return (
    <Over key={`${at.x} ${at.y}`} scrim={<Pressable accessibilityLabel="Close menu" style={[StyleSheet.absoluteFill, styles.still]} onPress={close} />}>
      <Surface
        material="sheet"
        radius={16}
        accessibilityRole="menu"
        {...box}
        style={[styles.menu, { width: wide, left: Math.max(8, Math.min(at.x, width - wide - 8)), top: Math.max(8, Math.min(at.y, height - tall - 8)), borderColor: '#8884' }]}
      >
        {items.map(({ label, Icon, onPress, danger, chosen }) => (
          <Pressable
            key={inWords(label)}
            accessibilityRole="menuitem"
            accessibilityLabel={inWords(label)}
            onPress={() => {
              close();
              onPress();
            }}
            style={(state) => [styles.row, (state as { hovered?: boolean }).hovered && { backgroundColor: colors.surfaceElevated }]}
          >
            {Icon ? <Icon size={17} color={danger ? colors.danger : colors.textMuted} /> : null}
            <Label label={label} style={{ color: danger ? colors.danger : colors.text, fontFamily: fonts.medium }} />
            {chosen ? <Check size={16} color={colors.accentText} /> : null}
          </Pressable>
        ))}
      </Surface>
    </Over>
  );
}

function Label({ label, style }: { label: MenuItem['label']; style: TextStyle }) {
  if (typeof label === 'string') return <Text numberOfLines={1} style={[styles.label, styles.fill, style]}>{label}</Text>;
  const { before, icon, name, after } = label;
  return (
    <View style={[styles.fill, styles.named]}>
      <Text style={[styles.label, style]}>{before}</Text>
      {icon ? <Image source={{ uri: icon }} style={styles.icon} resizeMode="contain" accessible={false} /> : null}
      {/* A long name gives way, not the words that say what it does. */}
      <Text numberOfLines={1} style={[styles.label, styles.name, style]}>{name}</Text>
      {after ? <Text style={[styles.label, style]}>{after}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  still: { cursor: 'auto' },
  menu: { position: 'absolute', padding: PAD, borderWidth: 1 },
  row: { height: ROW, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 10 },
  fill: { flex: 1, minWidth: 0 },
  label: { fontSize: 14, flexShrink: 0 },
  named: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  icon: { width: 18, height: 18 },
  name: { flexShrink: 1, minWidth: 0 },
});
