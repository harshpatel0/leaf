import { StyleSheet, Text, View } from 'react-native';

import { useFontFamily } from '@/hooks/useFontFamily';
import type { Bullet } from '@/transtrack/feed';

/** The round line marker, as TransTrack draws it. */
export function RideBullet({ bullet, size }: { bullet: Bullet; size: number }) {
  const fonts = useFontFamily();
  const scale = bullet.text.length > 2 ? 0.4 : bullet.text.length === 2 ? 0.5 : 0.58;
  return (
    <View style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: bullet.color }]}>
      <Text numberOfLines={1} style={[styles.text, { fontFamily: fonts.heavy, color: bullet.ink, fontSize: size * scale, lineHeight: size }]}>
        {bullet.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { alignItems: 'center', justifyContent: 'center' },
  text: { textAlign: 'center', textAlignVertical: 'center', includeFontPadding: false },
});
