import { ClipboardCopy } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { DEMO_LOOK, Glass } from '@/showcase/look';
import { MiniPhone } from '@/showcase/MiniPhone';

const { colors, fonts } = DEMO_LOOK;
const FERRY = '11:00 ferry from Barrack Street';
const LOCKER = 'Locker 47, code 2090';

/** What's happening, and for how long. */
const STEPS = [
  { does: 'waits', ms: 900 },
  { does: 'copies here', ms: 700 },
  { does: 'goes over', ms: 750 },
  { does: 'arrives there', ms: 2300 },
  { does: 'copies there', ms: 700 },
  { does: 'comes back', ms: 750 },
  { does: 'pastes here', ms: 2600 },
] as const;
const at = (does: (typeof STEPS)[number]['does']) => STEPS.findIndex((step) => step.does === does);

/** Text copied on the computer turns up on the phone, and the other way around. */
export function Copying({ playing, width, height }: { playing: boolean; width: number; height: number }) {
  const calm = useReducedMotion();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!playing || calm) return;
    const next = setTimeout(() => setStep((step + 1) % STEPS.length), STEPS[step].ms);
    return () => clearTimeout(next);
  }, [playing, calm, step]);
  const now = calm ? STEPS.length - 1 : step;

  const phone = Math.min(height * 0.5, width * 0.34);
  const gap = width * 0.05;
  const page = Math.min(width - phone - gap, 640);
  const tall = Math.min(height * 0.8, page * 0.72);
  /** From the middle of the page to the middle of the phone. */
  const far = page / 2 + gap + phone / 2;
  const size = Math.max(14, Math.min(20, page / 28));
  const words = { fontSize: size, lineHeight: size * 1.7, color: colors.text, fontFamily: fonts.regular };

  return (
    <View style={[styles.row, { width, height, gap }]} accessible accessibilityRole="image" accessibilityLabel="Text copied on the computer shows up on the phone, and text copied on the phone is pasted on the computer">
      <View style={[styles.page, { width: page, height: tall }]}>
        <View style={styles.bar}>
          {[0, 1, 2].map((i) => <View key={i} style={styles.dot} />)}
        </View>
        <View style={{ padding: size * 1.6, gap: size * 0.5 }}>
          <Text style={{ fontSize: size * 1.7, color: colors.text, fontFamily: fonts.heavy }}>Rottnest, Sunday</Text>
          <Text style={words}><Marked on={now >= at('copies here') && now < at('copies there')}>{FERRY}</Marked></Text>
          <Text style={words}>Bikes at the jetty, half past</Text>
          <Text style={words}>
            {now >= at('pastes here') ? LOCKER : ''}
            <Text style={{ color: colors.accent }}>|</Text>
          </Text>
        </View>
        <View style={styles.keys}>
          <Keys on={now === at('copies here')} label="Ctrl C" size={size} />
          <Keys on={now === at('pastes here')} label="Ctrl V" size={size} />
        </View>
      </View>
      <MiniPhone width={phone} height={Math.min(height, phone * 2)} look={DEMO_LOOK}>
        <Glass radius={28} x={18} y={150} style={styles.message}>
          <Text style={[styles.from, { fontFamily: fonts.bold, color: colors.text }]}>Mia</Text>
          <Text style={[styles.said, { fontFamily: fonts.regular, color: colors.text }]}><Marked on={now >= at('copies there')}>{LOCKER}</Marked></Text>
        </Glass>
        <Shown on={now >= at('arrives there')}>
          <Glass radius={28} x={18} y={300} style={styles.glance}>
            <ClipboardCopy size={26} color={colors.accent} />
            <View style={styles.fill}>
              <Text numberOfLines={2} style={[styles.said, { fontFamily: fonts.bold, color: colors.text }]}>{FERRY}</Text>
              <Text style={[styles.where, { fontFamily: fonts.regular, color: colors.textMuted }]}>Copied on Studio PC</Text>
            </View>
          </Glass>
        </Shown>
      </MiniPhone>
      <Flying from={(width - page - gap - phone) / 2 + page / 2} far={far} top={height / 2} there={now >= at('goes over') && now <= at('copies there')} on={now === at('goes over') || now === at('comes back')} label={now <= at('arrives there') ? FERRY : LOCKER} size={size} />
    </View>
  );
}

/** As text looks while it's chosen. */
function Marked({ on, children }: { on: boolean; children: string }) {
  return <Text style={on ? { backgroundColor: colors.accent, color: colors.accentInk } : null}>{children}</Text>;
}

function Keys({ on, label, size }: { on: boolean; label: string; size: number }) {
  return (
    <Shown on={on}>
      <View style={styles.key}>
        <Text style={{ fontSize: size, color: colors.text, fontFamily: fonts.bold }}>{label}</Text>
      </View>
    </Shown>
  );
}

function Shown({ on, children }: { on: boolean; children: React.ReactNode }) {
  const part = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    part.value = withTiming(on ? 1 : 0, { duration: 260, easing: Easing.out(Easing.cubic) });
  }, [on, part]);
  const style = useAnimatedStyle(() => ({ opacity: part.value, transform: [{ translateY: (1 - part.value) * 16 }, { scale: 0.94 + part.value * 0.06 }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** What was copied, on its way across. */
function Flying({ from, far, top, there, on, label, size }: { from: number; far: number; top: number; there: boolean; on: boolean; label: string; size: number }) {
  const place = useSharedValue(there ? 1 : 0);
  const seen = useSharedValue(0);
  useEffect(() => {
    place.value = withTiming(there ? 1 : 0, { duration: 700, easing: Easing.bezier(0.45, 0, 0.15, 1) });
  }, [there, place]);
  useEffect(() => {
    seen.value = withTiming(on ? 1 : 0, { duration: 180 });
  }, [on, seen]);
  const style = useAnimatedStyle(() => ({
    opacity: seen.value,
    transform: [{ translateX: place.value * far }, { translateY: -Math.sin(place.value * Math.PI) * 60 }, { scale: 0.9 + seen.value * 0.1 }],
  }));
  return (
    <Animated.View style={[styles.flying, { left: from - WIDTH / 2, top: top - 24 }, style]}>
      <View style={styles.chip}>
        <ClipboardCopy size={size} color={colors.accentInk} />
        <Text numberOfLines={1} style={{ fontSize: size * 0.9, color: colors.accentInk, fontFamily: fonts.bold }}>{label}</Text>
      </View>
    </Animated.View>
  );
}

const WIDTH = 360;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  page: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#17181C', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.16)' },
  bar: { height: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8, paddingHorizontal: 14, backgroundColor: '#22242A' },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: 'rgba(255, 255, 255, 0.28)' },
  keys: { position: 'absolute', right: 18, bottom: 18, flexDirection: 'row', gap: 8 },
  key: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, backgroundColor: '#2C2F37', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.2)' },
  message: { position: 'absolute', left: 18, top: 150, width: 324, padding: 20, gap: 4 },
  glance: { position: 'absolute', left: 18, top: 300, width: 324, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 16 },
  fill: { flex: 1 },
  from: { fontSize: 21 },
  said: { fontSize: 21, lineHeight: 29 },
  where: { fontSize: 18, lineHeight: 26 },
  flying: { position: 'absolute', width: WIDTH, alignItems: 'center', pointerEvents: 'none' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 16, height: 48, borderRadius: 24, backgroundColor: colors.accent },
});
