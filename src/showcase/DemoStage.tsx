import { createContext, useCallback, useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { useAppActive } from '@/hooks/useAppActive';
import { useColors } from '@/hooks/useColors';
import { Camera, ShotContext, WHOLE, type Shot } from '@/showcase/Camera';
import { DEMOS, type DemoId } from '@/showcase/demos';
import { PHONE, useYourLook } from '@/showcase/look';
import { MiniPhone } from '@/showcase/MiniPhone';

/** Which demo a settings page is showing, and how a row asks for its own. Null where there's no small phone (the search). */
export const DemoContext = createContext<{ demo: DemoId | null; show: (demo: DemoId) => void } | null>(null);
export const useDemo = () => useContext(DemoContext);

/** A small phone in your own look, acting out a setting, with the camera on the part it's about. */
export function DemoStage({ demo, height, whole, edge = 'round', playing = true, own }: { demo: DemoId; height: number; whole?: boolean; edge?: 'round' | 'show'; playing?: boolean; /** A scene of the caller's, in place of the demo. */ own?: { shot: Shot; scene: React.ReactNode } }) {
  const look = useYourLook();
  const colors = useColors();
  const active = useAppActive();
  const [width, setWidth] = useState(0);
  /** Where the scene has asked the camera to look, for the demo that asked. */
  const [asked, setAsked] = useState<{ demo: DemoId; shot: Shot } | null>(null);
  const lookAt = useCallback((next: Shot) => setAsked({ demo, shot: next }), [demo]);
  const { shot, Scene } = DEMOS[demo];
  const phone = ((height - 8) * PHONE.width) / PHONE.height;
  return (
    <View importantForAccessibility="no-hide-descendants" style={[{ height }, edge === 'round' ? [styles.panel, { backgroundColor: colors.tile }] : null]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <Camera shot={whole ? WHOLE : (own?.shot ?? (asked?.demo === demo ? asked.shot : shot))} width={phone} height={height - 8} viewWidth={width} viewHeight={height} edge={edge}>
          <MiniPhone width={phone} look={look}>
            <Animated.View key={own ? 'own' : demo} entering={FadeIn.duration(260)} exiting={FadeOut.duration(180)} style={StyleSheet.absoluteFill}>
              {own ? own.scene : <ShotContext.Provider value={lookAt}><Scene playing={active && playing} /></ShotContext.Provider>}
            </Animated.View>
          </MiniPhone>
        </Camera>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginHorizontal: 16, borderRadius: 30, overflow: 'hidden' },
});
