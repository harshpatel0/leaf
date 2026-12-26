import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Surface } from '@/ui/Surface';

import { useFetching } from '../link/fetching';

import { Moving } from './Moving';

/** Anything quicker isn't worth saying. */
const AFTER = 500;

/** Says that there's more on its way over Bluetooth, for as long as there is. */
export function Fetching() {
  const what = useFetching((now) => Object.keys(now).find((key) => now[key] > 0) ?? null);
  // Which has been going for a while. The next one starts its own wait.
  const [said, setSaid] = useState<string | null>(null);
  const colors = useColors();
  const fonts = useFontFamily();
  useEffect(() => {
    const later = setTimeout(() => setSaid(what), what ? AFTER : 0);
    return () => clearTimeout(later);
  }, [what]);
  if (!said || said !== what) return null;
  return (
    <Moving way="rise">
      <Surface material="sheet" radius={22} style={styles.all}>
        <ActivityIndicator size="small" color={colors.accent} />
        <Text accessibilityLiveRegion="polite" style={[styles.text, { fontFamily: fonts.medium, color: colors.text }]}>{said}</Text>
      </Surface>
    </Moving>
  );
}

const styles = StyleSheet.create({
  all: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 10, paddingHorizontal: 18, paddingVertical: 11 },
  text: { fontSize: 14, lineHeight: 20 },
});
