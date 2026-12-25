import { StyleSheet, View } from 'react-native';

import { Backdrop, LookProvider, PHONE, type Look } from '@/showcase/look';

/** The bezel around a phone's screen, for a clip or a small phone. `height` cuts its foot off, unless that's `whole`. */
export function PhoneFrame({ width, height, whole, children }: { width: number; height?: number; whole?: boolean; children: React.ReactNode }) {
  const bezel = Math.max(3, width * 0.022);
  // A recording has its status bar right up in the corners, so rounder ones would cut the time off.
  const radius = width * (whole ? 0.075 : 0.135);
  const cut = height !== undefined && !whole;
  const foot = cut ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottomWidth: 0, paddingBottom: 0 } : null;
  return (
    <View style={[styles.bezel, { width, height, padding: bezel, borderRadius: radius }, foot]}>
      <View style={[styles.screen, height !== undefined ? styles.fill : null, { borderRadius: radius - bezel }, foot]}>{children}</View>
    </View>
  );
}

/** A small phone running a scene, in a look. Laid out at PHONE's size and scaled, so scenes never think about size. */
export function MiniPhone({ width, height, look, children }: { width: number; height?: number; look: Look; children: React.ReactNode }) {
  const inner = width - Math.max(3, width * 0.022) * 2;
  const scale = inner / PHONE.width;
  return (
    <PhoneFrame width={width} height={height}>
      <View style={{ width: inner, height: PHONE.height * scale }}>
        <View style={[styles.stage, { transform: [{ scale }] }]}>
          <LookProvider value={look}>
            <Backdrop />
            {children}
          </LookProvider>
        </View>
      </View>
    </PhoneFrame>
  );
}

const styles = StyleSheet.create({
  bezel: { backgroundColor: '#101012', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.16)' },
  screen: { overflow: 'hidden', backgroundColor: '#000' },
  fill: { flex: 1 },
  stage: { ...PHONE, transformOrigin: 'top left', overflow: 'hidden' },
});
