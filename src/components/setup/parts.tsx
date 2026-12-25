import { Check, type LucideIcon } from 'lucide-react-native';
import type { ComponentType } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PressableSurface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** A row of choices that scrolls sideways, edge to edge, under a small heading. */
export function Strip({ title, children }: { title?: string; children: React.ReactNode }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.strip}>
      {title ? <Text style={[styles.heading, { color: colors.textMuted, fontFamily: fonts.semibold }]}>{title}</Text> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stripRow}>
        {children}
      </ScrollView>
    </View>
  );
}

/** One of a few, as a pill. */
export function Pill({ label, Icon, selected, font, onPress }: { label: string; Icon?: ComponentType<{ size: number; color: string }>; selected: boolean; font?: string; onPress: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const ink = selected ? colors.accentInk : colors.text;
  return (
    <PressableSurface
      material={selected ? 'accent' : 'inset'}
      radius={22}
      style={styles.pill}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={() => {
        haptics.step();
        onPress();
      }}
    >
      {Icon ? <Icon size={16} color={ink} /> : null}
      <Text style={[styles.pillText, { color: ink, fontFamily: font ?? fonts.medium }]}>{label}</Text>
    </PressableSurface>
  );
}

/** Something to switch on, saying what you get for it. */
export function Offer({
  Icon,
  title,
  sub,
  on,
  done,
  onPress,
}: {
  Icon: LucideIcon;
  title: string;
  sub?: string;
  on: boolean;
  /** Granted in Android, so there's nothing left to switch: a tick instead. */
  done?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const press = () => {
    haptics.step();
    onPress();
  };
  return (
    <PressableSurface
      material="inset"
      radius={20}
      style={styles.offer}
      disabled={done}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled: done }}
      onPress={press}
    >
      <Icon size={20} color={on ? colors.accentText : colors.textMuted} />
      <View style={styles.offerText}>
        <Text style={[styles.offerTitle, { color: colors.text, fontFamily: fonts.semibold }]}>{title}</Text>
        {sub ? <Text style={[styles.offerSub, { color: colors.textMuted, fontFamily: fonts.regular }]}>{sub}</Text> : null}
      </View>
      {done ? (
        <Tick on />
      ) : (
        <Switch
          value={on}
          onValueChange={press}
          importantForAccessibility="no"
          trackColor={{ false: colors.borderStrong, true: colors.accent }}
          thumbColor={on ? colors.accentInk : colors.text}
        />
      )}
    </PressableSurface>
  );
}

export function Tick({ on }: { on: boolean }) {
  const colors = useColors();
  return (
    <View style={[styles.tick, on ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.textFaint }]}>
      {on ? <Check size={14} color={colors.accentInk} strokeWidth={3} /> : null}
    </View>
  );
}

export const SIDE = 20;

const styles = StyleSheet.create({
  strip: { gap: 10, marginHorizontal: -SIDE },
  heading: { fontSize: 13, paddingHorizontal: SIDE },
  stripRow: { gap: 9, paddingHorizontal: SIDE },
  pill: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 17 },
  pillText: { fontSize: 15 },
  offer: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingLeft: 17, paddingRight: 14, paddingVertical: 11 },
  offerText: { flex: 1, gap: 2 },
  offerTitle: { fontSize: 16 },
  offerSub: { fontSize: 13, lineHeight: 17 },
  tick: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
