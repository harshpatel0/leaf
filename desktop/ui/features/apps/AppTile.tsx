import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import type { DeskApp } from '@/desk/format';

import { fast, useLink } from '../../link/link';
import { fetching } from '../../link/fetching';
import { iconAt } from '../../link/pictures';
import { mouse, pressed, type Mouse } from '../../parts/mouse';
import { useInset } from '../../parts/Plate';

/** Its icon, or its first letter until that's here: over Bluetooth, they come one at a time, unless this computer has them already. */
export function AppIcon({ app, size }: { app: DeskApp; size: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const inset = useInset();
  // Its address is another once the connection's a fast one.
  useLink(fast);
  const uri = iconAt(app.icon);
  const [ended, setEnded] = useState<{ uri: string; shown: boolean }>();
  const over = ended?.uri === uri;
  useEffect(() => {
    if (!uri || over) return;
    return fetching('Fetching more icons…');
  }, [uri, over]);
  const end = (shown: boolean) => () => uri && setEnded({ uri, shown });
  return (
    <View style={{ width: size, height: size }}>
      {over && ended?.shown ? null : (
        <View style={[StyleSheet.absoluteFill, styles.letter, { borderRadius: size / 2, backgroundColor: inset }]}>
          <Text style={{ fontFamily: fonts.bold, fontSize: size * 0.42, color: colors.text }}>{[...app.name][0]?.toUpperCase()}</Text>
        </View>
      )}
      {uri && !(over && !ended?.shown) ? <Image source={{ uri }} onLoad={end(true)} onError={end(false)} style={{ width: size, height: size }} resizeMode="contain" /> : null}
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
