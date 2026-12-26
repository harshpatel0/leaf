import { StyleSheet, Text } from 'react-native';

import { useFontFamily } from '@/hooks/useFontFamily';
import { usePageTextShadow } from '@/hooks/usePageTextShadow';

import { useOnPage } from './onPage';

/** Small words straight on the page, as the title bar has. */
export function TitleText({ children, strong = false }: { children: string; strong?: boolean }) {
  const page = useOnPage();
  const fonts = useFontFamily();
  const shadow = usePageTextShadow();
  return <Text numberOfLines={1} style={[styles.text, page.plain ? null : shadow, { color: strong ? page.strong : page.muted, fontFamily: strong ? fonts.semibold : fonts.medium }]}>{children}</Text>;
}

const styles = StyleSheet.create({ text: { fontSize: 13, flexShrink: 1 } });
