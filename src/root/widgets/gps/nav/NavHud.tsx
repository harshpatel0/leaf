import { ArrowLeft, ArrowRight, ArrowUp, ArrowUpLeft, ArrowUpRight, Camera, CornerUpLeft, CornerUpRight, Flag, RotateCcw, RotateCw, Undo2, X, type LucideIcon } from 'lucide-react-native';
import { createElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useNow } from '@/hooks/useNow';
import { clockText, minutesText, shortDistance } from '@/root/widgets/gps/nav/engine';
import { useNavLive, useNavStore } from '@/root/widgets/gps/nav/navStore';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';
import { GAP } from '@/utils/gap';

/** The arrow for a TomTom manoeuvre code. */
function maneuverIcon(maneuver: string): LucideIcon {
  const m = maneuver.toUpperCase();
  if (m.startsWith('ARRIVE')) return Flag;
  if (m.includes('ROUNDABOUT')) return m.includes('LEFT') ? RotateCcw : RotateCw;
  if (m.includes('UTURN')) return Undo2;
  const left = m.includes('LEFT');
  const right = m.includes('RIGHT');
  if (m.includes('SHARP') || m === 'TURN_LEFT' || m === 'TURN_RIGHT') return left ? ArrowLeft : right ? ArrowRight : ArrowUp;
  if (m.includes('BEAR') || m.includes('KEEP') || m.includes('EXIT') || m.includes('RAMP')) return left ? ArrowUpLeft : right ? ArrowUpRight : ArrowUp;
  if (left) return CornerUpLeft;
  if (right) return CornerUpRight;
  return ArrowUp;
}

/** What's next: the arrow, how far off, and what to do - the top of the navigation display. */
export function NavBanner({ compact = false }: { compact?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const route = useNavStore((s) => s.active?.route);
  const dest = useNavStore((s) => s.active?.dest);
  const next = useNavLive((s) => s.nextIndex);
  const metres = useNavLive((s) => s.nextMetres);
  const rerouting = useNavLive((s) => s.rerouting);
  const problem = useNavLive((s) => s.problem);
  if (!route || !dest) return null;
  const step = next !== null ? route.steps[next] : null;
  const icon = step ? maneuverIcon(step.maneuver) : ArrowUp;
  const size = compact ? 20 : 25;
  return (
    <Surface material="card" radius={compact ? 16 : 18} style={[styles.banner, compact && styles.bannerCompact]}>
      <View style={[styles.icon, compact && styles.iconCompact, { backgroundColor: colors.accent }]}>
        {createElement(icon, { size, color: colors.accentInk, strokeWidth: 2.4 })}
      </View>
      <View style={styles.text}>
        <Text style={[compact ? styles.distanceCompact : styles.distance, { color: colors.text, fontFamily: fonts.heavy }]} numberOfLines={1}>
          {rerouting ? 'Rerouting…' : metres !== null ? shortDistance(metres) : `To ${dest.name}`}
        </Text>
        <Text style={[styles.message, { color: colors.textMuted, fontFamily: fonts.medium }]} numberOfLines={1}>
          {problem ?? (step ? step.message : `Head to ${dest.name}`)}
        </Text>
      </View>
    </Surface>
  );
}

/** The posted limit as a round sign. */
export function LimitSign({ kmh, mph }: { kmh: number; mph: boolean }) {
  const fonts = useFontFamily();
  const colors = useColors();
  return (
    <View style={[styles.sign, { backgroundColor: '#fff' }]}>
      <Text style={[styles.signText, { color: '#111', fontFamily: fonts.heavy }]}>{mph ? Math.round(kmh * 0.621371) : kmh}</Text>
      <View style={[styles.signRing, { borderColor: colors.danger }]} pointerEvents="none" />
    </View>
  );
}

/** The bottom line while navigating: arrival time, minutes and distance to go, and a way to end it. */
export function NavFooter() {
  const colors = useColors();
  const fonts = useFontFamily();
  const secondsLeft = useNavLive((s) => s.secondsLeft);
  const metresLeft = useNavLive((s) => s.metresLeft);
  const camera = useNavLive((s) => s.cameraAhead);
  const route = useNavStore((s) => s.active?.route);
  const now = useNow();
  if (!route) return null;
  const seconds = secondsLeft || route.seconds;
  const metres = metresLeft || route.meters;
  return (
    <View style={styles.footerWrap}>
      {camera ? (
        <Surface material="card" radius={999} style={styles.camera}>
          <Camera size={13} color={colors.danger} />
          <Text style={[styles.cameraText, { color: colors.text, fontFamily: fonts.semibold }]}>{`Speed camera${GAP}${shortDistance(camera.metres)}`}</Text>
        </Surface>
      ) : null}
      <Surface material="card" radius={999} style={styles.footer}>
        <Text style={[styles.eta, { color: colors.accentText, fontFamily: fonts.heavy }]}>{clockText(now + seconds * 1000)}</Text>
        <Text style={[styles.etaMeta, { color: colors.textMuted, fontFamily: fonts.medium }]}>{`${minutesText(seconds)}${GAP}${shortDistance(metres)}`}</Text>
        <Pressable
          hitSlop={8}
          onPress={() => {
            haptics.step();
            useNavStore.getState().stop();
          }}
          style={[styles.end, { backgroundColor: colors.border }]}
        >
          <X size={14} color={colors.text} />
        </Pressable>
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingHorizontal: 8 },
  bannerCompact: { paddingVertical: 5, paddingHorizontal: 6, gap: 8 },
  icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  iconCompact: { width: 34, height: 34, borderRadius: 11 },
  text: { flex: 1, gap: 0 },
  distance: { fontSize: 21 },
  distanceCompact: { fontSize: 17 },
  message: { fontSize: 12.5 },
  sign: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  signRing: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 23, borderWidth: 4 },
  signText: { fontSize: 17, includeFontPadding: false },
  footerWrap: { gap: 6, alignItems: 'flex-start', flexShrink: 1 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 8, paddingVertical: 8 },
  eta: { fontSize: 18 },
  etaMeta: { fontSize: 13 },
  end: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  camera: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6 },
  cameraText: { fontSize: 12 },
});
