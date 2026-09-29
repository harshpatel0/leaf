import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { PressableSurface, Surface } from '@/ui/Surface';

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


/** A text setting (a key, an address), saved when you leave the field or press done. Shared with widgets. */
export function TextSetting({
  label,
  value,
  placeholder,
  onSave,
  secret = false,
  width = 180,
}: {
  label: string;
  value: string;
  placeholder: string;
  onSave: (value: string) => void;
  secret?: boolean;
  width?: number;
}) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [text, setText] = useState(value);
  const save = () => {
    const next = text.trim();
    if (next !== value) onSave(next);
  };
  return (
    <SettingRow label={label}>
      <Surface material="inset" radius={17} style={[styles.field, { width }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          onBlur={save}
          onSubmitEditing={save}
          returnKeyType="done"
          placeholder={placeholder}
          placeholderTextColor={colors.textFaint}
          secureTextEntry={secret}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.fieldInput, { color: colors.text, fontFamily: fonts.medium }]}
        />
      </Surface>
    </SettingRow>
  );
}

const styles = StyleSheet.create({
  field: {
    height: 34,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  fieldInput: {
    fontSize: 14,
    paddingVertical: 0,
  },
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
