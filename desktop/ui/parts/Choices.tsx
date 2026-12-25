import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Radio } from '@/ui/Sheet';

import { Faint, Title } from './Words';

interface Props<T extends string> {
  title: string;
  about?: string;
  choices: { id: T; label: string; about: string }[];
  chosen: T;
  onChoose: (id: T) => void;
}

/** One of a few, each with what it means. */
export function Choices<T extends string>({ title, about, choices, chosen, onChoose }: Props<T>) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <View style={styles.all} accessibilityRole="radiogroup" accessibilityLabel={title}>
      <Title>{title}</Title>
      {about ? <Faint>{about}</Faint> : null}
      {choices.map((choice) => (
        <Pressable key={choice.id} accessibilityRole="radio" accessibilityLabel={choice.label} aria-checked={choice.id === chosen} onPress={() => onChoose(choice.id)} style={styles.choice}>
          <Radio selected={choice.id === chosen} />
          <View style={styles.fill}>
            <Text style={[styles.label, { color: colors.text, fontFamily: fonts.medium }]}>{choice.label}</Text>
            <Faint>{choice.about}</Faint>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 10 },
  choice: { flexDirection: 'row', gap: 12, paddingVertical: 4 },
  fill: { flex: 1, gap: 2 },
  label: { fontSize: 15 },
});
