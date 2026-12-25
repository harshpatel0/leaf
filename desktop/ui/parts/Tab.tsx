import type { LucideIcon } from 'lucide-react-native';
import { useLayoutEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SurfaceFill } from '@/ui/Surface';

import { from, MS } from './motion';
import { elementOf } from './mouse';

/** One of the pages in the title bar. The highlight slides from the last one to this. */
export function Tab({ label, Icon, on, onPress }: { label: string; Icon: LucideIcon; on: boolean; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const ink = on ? colors.accentInk : colors.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={styles.tab}>
      <View style={styles.back}><SurfaceFill material="card" /></View>
      {on ? <Highlight /> : null}
      <Icon size={15} color={ink} />
      <Text numberOfLines={1} {...inked} style={[styles.label, { color: ink, fontFamily: fonts.medium }]}>{label}</Text>
    </Pressable>
  );
}

/** Where the highlight just was. */
let last: { left: number; width: number } | null = null;

function Highlight() {
  const ref = useRef<View>(null);
  useLayoutEffect(() => {
    const element = elementOf(ref);
    if (!element) return;
    const { left, width } = element.getBoundingClientRect();
    if (last) from(element, { transform: `translateX(${last.left - left}px)`, width: `${last.width}px` }, MS.page);
    last = null;
    return () => {
      const at = element.getBoundingClientRect();
      const mine = { left: at.left, width: at.width };
      last = mine;
      setTimeout(() => {
        if (last === mine) last = null;
      });
    };
  }, []);
  return <View ref={ref} style={styles.back}><SurfaceFill material="accent" /></View>;
}

/** Its colour changes as the highlight gets there (motion.ts). */
const inked = { dataSet: { inked: '' } } as object;

const styles = StyleSheet.create({
  tab: { height: 34, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 7 },
  back: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', borderRadius: 17, overflow: 'hidden' },
  label: { fontSize: 14, position: 'relative' },
});
