import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

interface Props {
  children: ReactNode;
  centre?: boolean;
}

export function Title({ children }: Props) {
  const colors = useColors();
  const fonts = useFontFamily();
  return <Text style={[styles.title, { fontFamily: fonts.bold, color: colors.text }]}>{children}</Text>;
}

export function Body({ children }: Props) {
  const colors = useColors();
  const fonts = useFontFamily();
  return <Text selectable style={[styles.body, { fontFamily: fonts.regular, color: colors.text }]}>{children}</Text>;
}

export function Faint({ children, centre = false }: Props) {
  const colors = useColors();
  const fonts = useFontFamily();
  return <Text style={[styles.body, centre && styles.centre, { fontFamily: fonts.regular, color: colors.textMuted }]}>{children}</Text>;
}

export function Problem({ children }: Props) {
  const colors = useColors();
  const fonts = useFontFamily();
  return <Text style={[styles.body, { fontFamily: fonts.regular, color: colors.danger }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  title: { fontSize: 18 },
  body: { fontSize: 14, lineHeight: 20 },
  centre: { textAlign: 'center', maxWidth: 400 },
});
