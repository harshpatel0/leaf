import { StyleSheet, View, type ViewProps } from 'react-native';

const blurred = StyleSheet.create({ glass: { backdropFilter: 'blur(28px)' } as object });

/** Leaf cuts its frost from a blurred copy of the wallpaper. A browser can blur what's behind. */
export function FrostView({ source, style, ...props }: ViewProps & { source: string | null }) {
  return <View {...props} style={[style, source ? blurred.glass : null]} />;
}
