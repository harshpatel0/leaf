import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import type { DeskApp } from '@/desk/format';

import { fast, useLink } from '../../link/link';
import { pictureAt } from '../../link/pictures';
import { mouse, pressed, type Mouse } from '../../parts/mouse';
import { useInset } from '../../parts/Plate';

/** Its icon, or its first letter: over Bluetooth, hundreds of pictures would hold up everything else. */
export function AppIcon({ app, size }: { app: DeskApp; size: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const inset = useInset();
  const quick = useLink(fast);
  const [missing, setMissing] = useState<string>();
  const uri = quick && app.icon !== missing ? pictureAt(app.icon) : undefined;
  if (uri) return <Image source={{ uri }} onError={() => setMissing(app.icon)} style={{ width: size, height: size }} resizeMode="contain" />;
  return (
    <View style={[styles.letter, { width: size, height: size, borderRadius: size / 2, backgroundColor: inset }]}>
      <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.42, color: colors.text }}>{[...app.name][0]?.toUpperCase()}</Text>
    </View>
  );
}

export function Tile({ name, onPress, onMenu, children }: { name: string; onPress: (event: Mouse) => void; onMenu?: (event: Mouse) => void; children: React.ReactNode }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const inset = useInset();
  return (
    <View {...mouse({ onContextMenu: onMenu })}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={name}
        onPress={pressed(onPress)}
        style={(state) => [styles.tile, (state as { hovered?: boolean }).hovered && { backgroundColor: inset }]}
      >
        <View style={styles.picture}>{children}</View>
        <Text numberOfLines={2} style={[styles.name, { fontFamily: fonts.regular, color: colors.text }]}>{name}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: 92, minHeight: 100, borderRadius: 18, alignItems: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 4 },
  picture: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  letter: { alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 12, lineHeight: 15, textAlign: 'center' },
});
