import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

const blurred = StyleSheet.create({ glass: { backdropFilter: 'blur(28px)' } as object });

/**
 * Leaf cuts its frost from a blurred copy of the wallpaper. A browser can blur what's behind, except for a whole screen (such as
 * "Take a breath"), which has nothing behind it: that gets the wallpaper itself.
 */
export function FrostView({ source, style, ...props }: ViewProps & { source: string | null }) {
  const [whole, setWhole] = useState(false);
  return (
    <View {...props} onLayout={({ nativeEvent: { layout } }) => setWhole(layout.width >= innerWidth && layout.height > innerHeight * 0.9)} style={[style, source && !whole ? blurred.glass : null]}>
      {source && whole ? <Image source={{ uri: source }} blurRadius={28} contentFit="cover" style={{ position: 'absolute', top: -60, left: -60, width: innerWidth + 120, height: innerHeight + 120 }} /> : null}
    </View>
  );
}
