import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

interface Props {
  children: string;
  /** A second, fainter line. */
  about?: string;
  /** Something's still going on. */
  busy?: boolean;
  Icon?: LucideIcon;
  /** A button, at its end. */
  action?: ReactNode;
}

/** Something small to tell you, in the corner with the others (Toasts.tsx). */
export function Toast({ children, about, busy = false, Icon, action }: Props) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <Surface material="sheet" radius={16} style={styles.all} role="status">
      {busy ? <View style={styles.spinner}><ActivityIndicator size={14} color={colors.accent} /></View> : Icon ? <Icon size={16} color={colors.accent} /> : null}
      <View style={styles.words}>
        <Text style={[styles.text, { fontFamily: fonts.medium, color: colors.text }]}>{children}</Text>
        {about ? <Text style={[styles.about, { fontFamily: fonts.regular, color: colors.textMuted }]}>{about}</Text> : null}
      </View>
      {action}
    </Surface>
  );
}

const styles = StyleSheet.create({
  all: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 9, maxWidth: '100%' },
  spinner: { width: 16, alignItems: 'center' },
  words: { flexShrink: 1 },
  text: { fontSize: 13, lineHeight: 18 },
  about: { fontSize: 12, lineHeight: 16 },
});
