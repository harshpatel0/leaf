import { StyleSheet, TextInput } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  placeholder: string;
  label: string;
  width?: number;
}

export function Field({ value, onChange, onEnter, placeholder, label, width }: Props) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      onSubmitEditing={onEnter}
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      accessibilityLabel={label}
      style={[styles.field, { width, fontFamily: fonts.regular, color: colors.text, borderColor: colors.textMuted }]}
    />
  );
}

const styles = StyleSheet.create({ field: { height: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 16, fontSize: 15 } });
