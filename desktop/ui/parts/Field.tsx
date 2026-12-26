import { useContext, type Ref } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { OnCardContext, SurfaceFill } from '@/ui/Surface';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  placeholder: string;
  label: string;
  width?: number;
  /** Starts with the keys, and with this much of it selected. */
  select?: [number, number];
  ref?: Ref<TextInput>;
  /** Not shown as it's typed. */
  secret?: boolean;
}

export function Field({ value, onChange, onEnter, placeholder, label, width, select, ref, secret = false }: Props) {
  const colors = useColors();
  const fonts = useFontFamily();
  const onCard = useContext(OnCardContext);
  return (
    <View style={{ width }}>
      {/* On a card it's painted to suit that; on the wallpaper it's frosted, as cards are. */}
      <SurfaceFill material={onCard ? 'inset' : 'card'} borderRadius={22} />
      <TextInput
        ref={ref}
        autoFocus={select !== undefined}
        onFocus={select && ((event) => (event.target as unknown as HTMLInputElement).setSelectionRange(...select))}
        value={value}
        secureTextEntry={secret}
        autoComplete={secret ? 'off' : undefined}
        onChangeText={onChange}
        onSubmitEditing={onEnter}
        submitBehavior="submit"
        // The same for LeafDesk, whose text fields only know this one.
        blurOnSubmit={false}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={label}
        style={[styles.field, { fontFamily: fonts.regular, color: colors.text, borderColor: colors.textMuted }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({ field: { height: 44, borderRadius: 22, borderWidth: 1, paddingHorizontal: 16, fontSize: 15 } });
