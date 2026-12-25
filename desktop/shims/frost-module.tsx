import { StyleSheet, View, type ViewProps } from 'react-native';

/** Leaf's frosted glass. The phone blurs a copy of the picture; a computer can blur what's really behind, by as much for its size. */
export function FrostView({ source, style, ...props }: ViewProps & { source: string | null }) {
  return <View {...props} style={[style, source ? (blur as object) : null]} />;
}

const { blur } = StyleSheet.create({ blur: { backdropFilter: 'blur(20px)' } as object });
