import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

interface GridCellProps {
  label: string;
  /** Base64 or URI icon source. Falls back to an initial when absent. */
  iconUri?: string;
  /** Drawers render icon-only, no background box behind the icon. */
  chromeless?: boolean;
}

/** The single icon/card grid primitive - shared by the app drawer, tiles, and drawers. */
export function GridCell({ label, iconUri, chromeless = false }: GridCellProps) {
  const fonts = useFontFamily();
  const colors = useColors();

  return (
    <View style={styles.cell}>
      <View style={[styles.iconWrap, chromeless ? null : { backgroundColor: colors.surfaceElevated }]}>
        {iconUri ? (
          <Image source={{ uri: iconUri }} style={styles.icon} contentFit="contain" />
        ) : (
          <Text style={[styles.iconFallback, { fontFamily: fonts.medium, color: colors.text }]}>
            {label.charAt(0).toUpperCase()}
          </Text>
        )}
      </View>
      <Text style={[styles.label, { fontFamily: fonts.regular, color: colors.textMuted }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cell: {
    aspectRatio: 0.68,
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 6,
  },
  iconWrap: {
    width: '68%',
    aspectRatio: 1,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  icon: {
    width: '100%',
    height: '100%',
  },
  iconFallback: {
    fontSize: 20,
  },
  label: {
    fontSize: 12,
    maxWidth: '100%',
  },
});
