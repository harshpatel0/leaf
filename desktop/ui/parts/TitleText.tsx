import { StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';

/** Small words straight on the page, as the title bar has. */
export function TitleText({ children, strong = false }: { children: string; strong?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();
  return <Text numberOfLines={1} style={[styles.text, shadow, { color: strong ? colors.onPage : colors.onPageMuted, fontFamily: strong ? fonts.semibold : fonts.medium }]}>{children}</Text>;
}

const styles = StyleSheet.create({ text: { fontSize: 13, flexShrink: 1 } });
