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
  /** Starts with the keys, and with this much of it selected. */
  select?: [number, number];
  /** Not shown as it's typed. */
  secret?: boolean;
}

export function Field({ value, onChange, onEnter, placeholder, label, width, select, secret = false }: Props) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <TextInput
      autoFocus={select !== undefined}
      onFocus={select && ((event) => (event.target as unknown as HTMLInputElement).setSelectionRange(...select))}
      value={value}
      secureTextEntry={secret}
      autoComplete={secret ? 'off' : undefined}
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
