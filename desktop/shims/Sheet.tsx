import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { X } from 'lucide-react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { askingBox, Over } from '../ui/parts/Moving';
import { Portal } from './Portal';
import { SurfaceFill } from '@/ui/Surface';

export { Radio, SHEET_OPEN_MS } from '@/ui/Sheet';

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

/** Leaf's sheets, as a dialog in the middle of the window. Escape or a click beside it closes it. */
export function Sheet({ visible, onClose, title, children }: Props) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { height } = useWindowDimensions();
  useEffect(() => {
    if (!visible) return;
    const press = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // So what's behind it doesn't take it for its own (useKeys): by then this one may be gone.
      event.preventDefault();
      onClose();
    };
    // Before a field gets it, which would keep it.
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [visible, onClose]);
  if (!visible) return null;
  return (
    <Portal>
      <Over style={styles.over} scrim={<Pressable accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlayScrim }]} />}>
        <View style={[styles.panel, { maxHeight: height * 0.84 }]} aria-modal {...askingBox}>
          <SurfaceFill material="sheet" />
          <View style={styles.top}>
            <Text style={[styles.title, { color: colors.text, fontFamily: fonts.bold }]}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose}>
              <X size={20} color={colors.textMuted} />
            </Pressable>
          </View>
          {children}
        </View>
      </Over>
    </Portal>
  );
}

const styles = StyleSheet.create({
  over: { alignItems: 'center', justifyContent: 'center', padding: 20 },
  panel: { width: '100%', maxWidth: 560, borderRadius: 28, overflow: 'hidden', paddingBottom: 18 },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, paddingTop: 20, paddingBottom: 14 },
  title: { flex: 1, fontSize: 22 },
});
