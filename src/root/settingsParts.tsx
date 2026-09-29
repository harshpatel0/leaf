import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PressableSurface } from '@/ui/Surface';

/** One labelled line inside a card's settings: label left, controls right. Shared with widgets. */
export function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={[styles.settingRow, { borderTopColor: colors.border }]}>
      <Text style={[styles.settingLabel, { color: colors.text, fontFamily: fonts.medium }]}>{label}</Text>
      <View style={styles.settingControls}>{children}</View>
    </View>
  );
}

/** Round icon / text button for card settings. Shared with widgets. */
export function SmallButton({
  children,
  onPress,
  disabled,
  selected,
}: {
  children: React.ReactNode;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
}) {
  return (
    <PressableSurface
      material={selected ? 'accent' : 'inset'}
      radius={17}
      onPress={onPress}
      disabled={disabled}
      style={[styles.smallButton, disabled && styles.disabled]}
    >
      {children}
    </PressableSurface>
  );
}


const styles = StyleSheet.create({
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 50,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  settingLabel: {
    flexShrink: 1,
    fontSize: 15,
  },
  settingControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  disabled: {
    opacity: 0.3,
  },
  smallButton: {
    minWidth: 36,
    height: 34,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
