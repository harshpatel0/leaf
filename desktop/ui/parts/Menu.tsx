import { Check, type LucideIcon } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { create } from 'zustand';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

import { box, Over } from './Moving';
import type { Mouse } from './mouse';

export interface MenuItem {
  label: string;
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
  const tall = items.length * ROW + PAD * 2;
  return (
    <Over key={`${at.x} ${at.y}`} scrim={<Pressable accessibilityLabel="Close menu" style={[StyleSheet.absoluteFill, styles.still]} onPress={close} />}>
      <Surface
        material="sheet"
        radius={16}
        accessibilityRole="menu"
        {...box}
        style={[styles.menu, { left: Math.max(8, Math.min(at.x, width - WIDTH - 8)), top: Math.max(8, Math.min(at.y, height - tall - 8)), borderColor: '#8884' }]}
      >
        {items.map(({ label, Icon, onPress, danger, chosen }) => (
          <Pressable
            key={label}
            accessibilityRole="menuitem"
            onPress={() => {
              close();
              onPress();
            }}
            style={(state) => [styles.row, (state as { hovered?: boolean }).hovered && { backgroundColor: colors.surfaceElevated }]}
          >
            {Icon ? <Icon size={17} color={danger ? colors.danger : colors.textMuted} /> : null}
            <Text numberOfLines={1} style={[styles.label, { color: danger ? colors.danger : colors.text, fontFamily: fonts.medium }]}>{label}</Text>
            {chosen ? <Check size={16} color={colors.accentText} /> : null}
          </Pressable>
        ))}
      </Surface>
    </Over>
  );
}

const styles = StyleSheet.create({
  still: { cursor: 'auto' },
  menu: { position: 'absolute', width: WIDTH, padding: PAD, borderWidth: 1 },
  row: { height: ROW, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 10 },
  label: { flex: 1, fontSize: 14 },
});
