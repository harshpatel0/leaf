import { Footprints } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { openTransTrack } from '@/native/transtrack';
import { act } from '@/transtrack/act';
import { LEAVE_LINK, leaveTitle } from '@/transtrack/describe';
import type { LeaveAlert } from '@/transtrack/feed';
import { PressableSurface } from '@/ui/Surface';

/** A leave alert that's on now: when to go and what for. Tap to change it in TransTrack; Done quiets it for today. */
export function LeaveRow({ alert, now }: { alert: LeaveAlert; now: number }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const [busy, setBusy] = useState(false);
  const go = now >= alert.leaveAt;
  const ink = go ? colors.accentInk : colors.text;
  return (
    <PressableSurface material={go ? 'accent' : 'inset'} radius={16} style={styles.row} onPress={() => openTransTrack(LEAVE_LINK)}>
      <Footprints size={18} color={ink} />
      <View style={styles.text}>
        <Text style={[styles.title, { color: ink, fontFamily: fonts.bold }]}>{leaveTitle(alert, now)}</Text>
        <Text style={[styles.sub, { color: ink, fontFamily: fonts.medium }]}>{alert.text}</Text>
      </View>
      <Text
        suppressHighlighting
        accessibilityRole="button"
        accessibilityLabel="Done for today"
        style={[styles.done, { color: ink, fontFamily: fonts.bold }, busy && styles.busy]}
        onPress={() => {
          if (busy) return;
          setBusy(true);
          void act('leaveDone', alert.id).finally(() => setBusy(false));
        }}
      >
        Done
      </Text>
    </PressableSurface>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingVertical: 10 },
  text: { flex: 1, gap: 1 },
  title: { fontSize: 15 },
  sub: { fontSize: 12, opacity: 0.85 },
  done: { fontSize: 13, paddingHorizontal: 14, paddingVertical: 10 },
  busy: { opacity: 0.4 },
});
