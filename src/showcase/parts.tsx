import { Image } from 'expo-image';
import { Check, CloudSun, Copy, Leaf, type LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { DRAWER_ICONS, type DrawerIconKey } from '@/consts/drawerIcons';
import type { FontWeights } from '@/consts/fonts';
import type { InstalledApp } from '@/data/installedAppsStore';
import { useResolvedAppIcon } from '@/hooks/useResolvedAppIcon';
import { useVisibleApps } from '@/hooks/useVisibleApps';
import { Glass, PHONE, useLook } from '@/showcase/look';

/** How things move in a small phone: quick to leave, soft to land. */
export const GLIDE = { damping: 22, stiffness: 170, mass: 0.9 } as const;
export const POP = { damping: 14, stiffness: 220, mass: 0.7 } as const;

/**
 * Walks through a scene's steps, each lasting that many ms, then starts over. Stopped (or with motion turned down in
 * Android), it rests on `still`: the step that says the most in one picture.
 */
export function useSteps(lengths: readonly number[], playing: boolean, still = lengths.length - 1): number {
  const calm = useReducedMotion();
  const moving = playing && !calm;
  const [step, setStep] = useState(0);
  const now = moving ? step % lengths.length : still;
  useEffect(() => {
    if (!moving) return;
    const timer = setTimeout(() => setStep((now + 1) % lengths.length), lengths[now]);
    return () => clearTimeout(timer);
  }, [moving, now, lengths]);
  return now;
}

/** A value that springs to wherever it's told to be. */
export function useGlide(to: number, spring: { damping: number; stiffness: number; mass: number } = GLIDE): SharedValue<number> {
  const value = useSharedValue(to);
  useEffect(() => {
    value.value = withSpring(to, spring);
  }, [to, spring, value]);
  return value;
}

/** Slides and fades as `on` changes: from `dx`, `dy` and `scale` when off. */
export function Appear({
  on,
  dx = 0,
  dy = 0,
  scale = 1,
  spring,
  late,
  style,
  children,
}: {
  on: boolean;
  dx?: number;
  dy?: number;
  scale?: number;
  spring?: { damping: number; stiffness: number; mass: number };
  /** Only there for the second half, so what's moving out of its place has gone first. */
  late?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const shown = useGlide(on ? 1 : 0, spring);
  const moved = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, late ? (shown.value - 0.55) * 2.3 : shown.value * 1.4)),
    transform: [{ translateX: (1 - shown.value) * dx }, { translateY: (1 - shown.value) * dy }, { scale: scale + (1 - scale) * shown.value }],
  }));
  return <Animated.View style={[style, moved]}>{children}</Animated.View>;
}

/** Text in the phone's own font and colour. */
export function T({
  size = 13,
  weight = 'medium',
  color,
  onPage,
  style,
  children,
}: {
  size?: number;
  weight?: keyof FontWeights;
  color?: string;
  /** Drawn straight onto the picture, so it has the page's own colour and shadow. */
  onPage?: boolean;
  style?: StyleProp<TextStyle>;
  children: React.ReactNode;
}) {
  const { colors, fonts } = useLook();
  return (
    <Text
      numberOfLines={1}
      allowFontScaling={false}
      style={[
        { fontSize: size, fontFamily: fonts[weight], color: color ?? (onPage ? colors.onPage : colors.text) },
        onPage ? { textShadowColor: colors.onPageShadow, textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } } : null,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/** Where a finger is: a ring that presses in while `down`. */
export function Finger({ x, y, down, shown = true }: { x: number; y: number; down: boolean; shown?: boolean }) {
  const left = useGlide(x);
  const top = useGlide(y);
  const press = useSharedValue(0);
  const seen = useSharedValue(0);
  useEffect(() => {
    press.value = withTiming(down ? 1 : 0, { duration: 140 });
    seen.value = withTiming(shown ? 1 : 0, { duration: 200 });
  }, [down, shown, press, seen]);
  const style = useAnimatedStyle(() => ({
    opacity: seen.value * (0.35 + press.value * 0.5),
    transform: [{ translateX: left.value - 22 }, { translateY: top.value - 22 }, { scale: 1 - press.value * 0.28 }],
  }));
  return <Animated.View pointerEvents="none" style={[styles.finger, style]} />;
}

export function StatusBar() {
  return (
    <View style={styles.status}>
      <T size={12} onPage>
        10:12
      </T>
    </View>
  );
}

/** Apps people know, most wanted first, to fill a small phone with: whichever of these are installed, then any others. */
const WANTED = [
  'com.google.android.dialer', 'com.samsung.android.dialer', 'com.whatsapp', 'com.google.android.apps.messaging', 'com.android.chrome',
  'com.spotify.music', 'com.google.android.youtube', 'com.instagram.android', 'com.google.android.GoogleCamera', 'com.sec.android.app.camera',
  'com.android.camera2', 'com.google.android.gm', 'com.google.android.apps.maps', 'com.google.android.apps.photos', 'com.reddit.frontpage',
  'com.netflix.mediaclient', 'com.discord', 'com.google.android.calendar', 'com.android.vending', 'com.android.settings',
];

/** What belongs in the Social drawer. */
const SOCIAL = [
  'com.whatsapp', 'com.instagram.android', 'com.discord', 'com.reddit.frontpage', 'com.snapchat.android', 'com.zhiliaoapp.musically',
  'org.telegram.messenger', 'com.facebook.orca', 'com.twitter.android', 'com.facebook.katana', 'com.google.android.apps.messaging',
  'org.thoughtcrime.securesms', 'com.instagram.barcelona', 'com.linkedin.android', 'com.bereal.ft',
];

/** The phone's own social apps, up to two rows of them, or a row of whatever it has if there are hardly any. */
export function useSocialApps(): InstalledApp[] {
  const apps = useVisibleApps();
  const some = useDemoApps(5, 3);
  return useMemo(() => {
    const social = SOCIAL.map((name) => apps.find((app) => app.packageName === name)).filter((app) => app !== undefined);
    return social.length < 3 ? some : social.slice(0, 10);
  }, [apps, some]);
}

export function useDemoApps(count: number, skip = 0): InstalledApp[] {
  const apps = useVisibleApps();
  return useMemo(() => {
    const known = WANTED.map((name) => apps.find((app) => app.packageName === name)).filter((app) => app !== undefined);
    const rest = apps.filter((app) => !WANTED.includes(app.packageName));
    return [...known, ...rest].slice(skip, skip + count);
  }, [apps, count, skip]);
}

export function AppIcon({ app, size }: { app: InstalledApp; size: number }) {
  const uri = useResolvedAppIcon(app.packageName, app.iconUri);
  return <Image source={uri ? { uri } : null} style={{ width: size, height: size }} contentFit="contain" transition={0} />;
}

const CELL = 64;
export const TILE = { width: CELL, height: 72, gap: 5 } as const;

/** An app's tile. `x` and `y` are where it is on the screen, for the glass. */
export function AppTile({ app, x, y, dot, style }: { app?: InstalledApp; x: number; y: number; dot?: boolean; style?: StyleProp<ViewStyle> }) {
  const { colors } = useLook();
  return (
    <Glass material="tile" radius={14} x={x} y={y} style={[styles.tile, style]}>
      {app ? <AppIcon app={app} size={27} /> : <View style={[styles.noIcon, { backgroundColor: colors.borderStrong }]} />}
      <T size={9.5} style={styles.tileName}>
        {app?.label ?? ''}
      </T>
      {dot ? <View style={[styles.dot, { backgroundColor: colors.accent }]} /> : null}
    </Glass>
  );
}

export function PinnedRow({ y }: { y: number }) {
  const apps = useDemoApps(5);
  return (
    <View style={[styles.pinned, { top: y }]}>
      {[0, 1, 2, 3, 4].map((i) => (
        <AppTile key={i} app={apps[i]} x={10 + i * (CELL + TILE.gap)} y={y} dot={i === 1} />
      ))}
    </View>
  );
}

/** The bottom bar. */
export function Bar({ hint = 'Tap to search for apps', children }: { hint?: string; children?: React.ReactNode }) {
  const { colors } = useLook();
  return (
    <>
      <Glass material="card" radius={23} x={10} y={BAR_Y} style={styles.bar}>
        {children ?? (
          <T size={12.5} weight="regular" color={colors.textMuted}>
            {hint}
          </T>
        )}
      </Glass>
      <View style={[styles.leaf, { backgroundColor: colors.text }]}>
        <Leaf size={15} color={colors.backgroundSolid} strokeWidth={2.2} />
      </View>
      <View style={[styles.handle, { backgroundColor: colors.onPage }]} />
    </>
  );
}
export const BAR_Y = 706;

/** A pinned card's strip along the top. */
export function Strip({ y, slim, title, detail, Icon = CloudSun, bar }: { y: number; slim?: boolean; title: string; detail: string; Icon?: LucideIcon; bar?: number }) {
  const { colors } = useLook();
  const height = useGlide(slim ? 30 : 44);
  const top = useGlide(y);
  const box = useAnimatedStyle(() => ({ height: height.value, top: top.value }));
  return (
    <Animated.View style={[styles.strip, box]}>
      <Glass material="card" radius={16} x={10} y={y} style={styles.stripBody}>
        <Icon size={slim ? 12 : 15} color={colors.text} />
        <T size={slim ? 11.5 : 13} weight="bold">
          {title}
        </T>
        <T size={slim ? 10.5 : 11.5} weight="regular" color={colors.textMuted} style={styles.grow}>
          {detail}
        </T>
        {bar !== undefined ? <View style={[styles.stripBar, { backgroundColor: colors.accent, width: `${bar * 100}%` }]} /> : null}
      </Glass>
    </Animated.View>
  );
}

export interface DemoDrawer {
  name: string;
  icon: DrawerIconKey;
  dash?: boolean;
}
export const DRAWERS: DemoDrawer[] = [
  { name: 'Social', icon: 'social', dash: true },
  { name: 'Watch & listen', icon: 'entertainment' },
  { name: 'Work', icon: 'briefcase' },
  { name: 'Out & about', icon: 'favorites' },
];

/** A drawer's name on Tiles. */
export function DrawerName({ drawer, open, align = 'left' }: { drawer: DemoDrawer; open?: boolean; align?: 'left' | 'center' | 'right' }) {
  const { colors } = useLook();
  const Glyph = DRAWER_ICONS[drawer.icon];
  return (
    <View style={[styles.name, { justifyContent: align === 'left' ? 'flex-start' : align === 'center' ? 'center' : 'flex-end' }]}>
      <Glyph size={14} color={open ? colors.accent : colors.onPageMuted} strokeWidth={2.2} />
      <T size={24} weight="heavy" onPage>
        {drawer.name}
      </T>
      {drawer.dash ? <View style={[styles.dash, { backgroundColor: colors.accent }]} /> : null}
    </View>
  );
}

/** An At a Glance card, as on Tiles. */
export function GlanceCard({ y, picture, title, detail, code, copied }: { y: number; picture: React.ReactNode; title?: string; detail: string; code?: string; copied?: boolean }) {
  const { colors } = useLook();
  return (
    <Glass material="card" radius={22} x={30} y={y} style={styles.glance}>
      <View style={styles.glancePicture}>{picture}</View>
      <View style={styles.grow}>
        {code ? (
          <View style={styles.code}>
            {[...code].map((digit, i) => (
              <View key={i} style={[styles.digit, { backgroundColor: colors.backgroundSolid }, i === 3 && styles.half]}>
                <T size={11} weight="bold" color={colors.accentText}>
                  {digit}
                </T>
              </View>
            ))}
          </View>
        ) : (
          <T size={12.5} weight="bold">
            {title}
          </T>
        )}
        <T size={10.5} weight="regular" color={colors.textMuted}>
          {detail}
        </T>
      </View>
      {code ? copied ? <Check size={15} color={colors.accent} strokeWidth={3} /> : <Copy size={13} color={colors.textMuted} /> : null}
    </Glass>
  );
}

const styles = StyleSheet.create({
  finger: { position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255, 255, 255, 0.55)', borderWidth: 2, borderColor: 'rgba(255, 255, 255, 0.95)', boxShadow: '0 2 10 rgba(0, 0, 0, 0.35)' },
  status: { position: 'absolute', left: 16, top: 8 },
  tile: { width: CELL, height: TILE.height, alignItems: 'center', justifyContent: 'center', gap: 5 },
  tileName: { maxWidth: CELL - 8, textAlign: 'center' },
  noIcon: { width: 27, height: 27, borderRadius: 14 },
  dot: { position: 'absolute', right: 7, top: 7, width: 5, height: 5, borderRadius: 3 },
  pinned: { position: 'absolute', left: 10, flexDirection: 'row', gap: TILE.gap },
  bar: { position: 'absolute', left: 10, top: BAR_Y, width: PHONE.width - 20, height: 46, justifyContent: 'center', paddingLeft: 18, paddingRight: 48 },
  leaf: { position: 'absolute', right: 17, top: BAR_Y + 7, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  handle: { position: 'absolute', left: 135, top: 767, width: 90, height: 3, borderRadius: 2, opacity: 0.8 },
  strip: { position: 'absolute', left: 10, width: PHONE.width - 20 },
  stripBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14 },
  stripBar: { position: 'absolute', left: 0, bottom: 0, height: 2.5 },
  grow: { flex: 1 },
  name: { height: 41, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 18 },
  dash: { width: 13, height: 3.5, borderRadius: 2 },
  glance: { position: 'absolute', left: 30, top: 0, width: PHONE.width - 60, height: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 9, paddingRight: 16 },
  glancePicture: { width: 28, height: 28, borderRadius: 14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  code: { flexDirection: 'row', gap: 3, marginBottom: 2 },
  digit: { width: 14, height: 17, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  half: { marginLeft: 6 },
});
