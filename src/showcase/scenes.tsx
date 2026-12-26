import { CalendarDays, Clock, Hourglass, ListChecks, Lock, Moon, Music, Package, Sparkles, Timer, X, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { isLightTheme } from '@/consts/colors';
import { chatPicture } from '@/native/notifications';
import { Image } from 'expo-image';
import { useShot, type Shot } from '@/showcase/Camera';
import { Glass, PHONE, useLook } from '@/showcase/look';
import {
  Appear,
  AppIcon,
  AppTile,
  Bar,
  BAR_Y,
  DrawerName,
  DRAWERS,
  Finger,
  GlanceCard,
  PinnedRow,
  POP,
  StatusBar,
  Strip,
  T,
  TILE,
  useDemoApps,
  useSocialApps,
  useGlide,
  useSteps,
} from '@/showcase/parts';
import { CameraDot, Veil } from '@/showcase/Veil';

/**
 * What a small phone can act out. Each takes `playing` and the setting's value where it has one, uses your own look and
 * apps, and rests on its most telling moment when it isn't playing.
 */
export interface SceneProps {
  playing: boolean;
}

export type Vertical = 'top' | 'middle' | 'bottom';
export type Horizontal = 'left' | 'center' | 'right';

/** Top of Leaf Assistant's sheet. */
const ASK_Y = 520;
const PIN_Y = 622;
const NAME = 41;
/** Room for drawers: under the pinned card, above the pinned apps. */
const TOP = 92;
const FOOT = 610;

const pinX = (i: number) => 10 + i * (TILE.width + TILE.gap);

/** Where the drawers' names start, for a position. */
function namesTop(vertical: Vertical, height: number, foot = FOOT): number {
  if (vertical === 'top') return TOP;
  if (vertical === 'middle') return (TOP + foot - height) / 2;
  return foot - height;
}

function Names({ vertical = 'bottom', horizontal = 'left', foot }: { vertical?: Vertical; horizontal?: Horizontal; foot?: number }) {
  const top = useGlide(namesTop(vertical, DRAWERS.length * NAME, foot));
  const style = useAnimatedStyle(() => ({ top: top.value }));
  return (
    <Animated.View style={[styles.names, style]}>
      {DRAWERS.map((drawer) => (
        <DrawerName key={drawer.name} drawer={drawer} align={horizontal} />
      ))}
    </Animated.View>
  );
}

const Weather = ({ y = 34, slim }: { y?: number; slim?: boolean }) => <Strip y={y} slim={slim} title="Today" detail="24° Sunny" />;

/** Home, as it is: for the settings you can simply see (theme, accent, font, background, icons, drawer position). */
export function HomeScene({ vertical, horizontal, drawers = true }: { vertical?: Vertical; horizontal?: Horizontal; drawers?: boolean }) {
  return (
    <>
      <StatusBar />
      <Weather />
      <Appear on={drawers} dy={20} style={StyleSheet.absoluteFill}>
        <Names vertical={vertical} horizontal={horizontal} />
      </Appear>
      <PinnedRow y={PIN_Y} />
      <Bar />
    </>
  );
}

const OPEN_STEPS = [1000, 260, 2400, 260, 500] as const;

/** Tap a drawer and its apps are there. */
export function DrawersScene({ playing }: SceneProps) {
  const step = useSteps(OPEN_STEPS, playing, 2);
  const open = step === 2 || step === 3;
  const apps = useSocialApps();
  const grid = Math.ceil(apps.length / 5) * (TILE.height + TILE.gap);
  const foot = FOOT - DRAWERS.length * NAME;
  const lift = useGlide(open ? -grid - 8 : 0);
  const name = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }] }));
  return (
    <>
      <StatusBar />
      <Weather />
      <Animated.View style={[styles.names, { top: foot }, name]}>
        <DrawerName drawer={DRAWERS[0]} open={open} />
      </Animated.View>
      {apps.map((app, i) => {
        const x = pinX(i % 5);
        const y = foot + NAME - grid - 4 + Math.floor(i / 5) * (TILE.height + TILE.gap);
        return (
          <Appear key={app.packageName} on={open} late dy={-10} style={{ position: 'absolute', left: x, top: y }}>
            <AppTile app={app} x={x} y={y} />
          </Appear>
        );
      })}
      <View style={[styles.names, { top: foot + NAME }]}>
        {DRAWERS.slice(1).map((drawer) => (
          <DrawerName key={drawer.name} drawer={drawer} />
        ))}
      </View>
      <PinnedRow y={PIN_Y} />
      <Bar />
      <Finger x={90} y={open ? foot - grid + 12 : foot + 20} down={step === 1 || step === 3} shown={step === 1 || step === 3} />
    </>
  );
}

const CLOSE_STEPS = [700, 240, 1500, 1100] as const;

/** Coming home: the app shrinks into its tile, or Android's own animation plays and the tile bounces. */
export function CloseScene({ playing, on }: SceneProps & { on: boolean }) {
  const { colors } = useLook();
  const step = useSteps(CLOSE_STEPS, playing, 3);
  const app = useDemoApps(5)[2];
  const open = step === 2;
  const shown = useGlide(open ? 1 : 0, on ? undefined : POP);
  const x = pinX(2);
  const window = useAnimatedStyle(() => {
    const t = Math.max(0, shown.value);
    if (!on) return { left: 0, top: (1 - t) * 60, width: PHONE.width, height: PHONE.height, opacity: Math.min(1, t * 2), borderRadius: 24, transform: [{ scale: 0.86 + 0.14 * t }] };
    return {
      left: x * (1 - t),
      top: PIN_Y * (1 - t),
      width: TILE.width + (PHONE.width - TILE.width) * t,
      height: TILE.height + (PHONE.height - TILE.height) * t,
      opacity: Math.min(1, t * 5),
      borderRadius: 14 + 10 * (1 - t),
      transform: [{ scale: 1 }],
    };
  });
  const bounce = useGlide(!on && step === 3 ? 1.12 : 1, POP);
  const tile = useAnimatedStyle(() => ({ transform: [{ scale: bounce.value }] }));
  return (
    <>
      <StatusBar />
      <Weather />
      <Names />
      <PinnedRow y={PIN_Y} />
      {on ? null : (
        <Animated.View style={[{ position: 'absolute', left: x, top: PIN_Y }, tile]}>
          <AppTile app={app} x={x} y={PIN_Y} />
        </Animated.View>
      )}
      <Bar />
      <Animated.View style={[styles.window, { backgroundColor: colors.surfaceElevated }, window]}>{app ? <AppIcon app={app} size={64} /> : null}</Animated.View>
      <Finger x={x + 32} y={PIN_Y + 36} down={step === 1} shown={step === 1} />
    </>
  );
}

const FOLDER_STEPS = [900, 260, 2600] as const;

/** Which spot in the row the folder has. */
const FOLDER_AT = 2;
const ROW = TILE.height + TILE.gap;
/** The panel is half the screen, as the real one is. */
const PANEL = { y: PIN_Y + TILE.height - 390, height: 390 } as const;
const BUBBLE = 76;

/** Something that glides to its place on the screen. */
function At({ x, y, children }: { x: number; y: number; children: React.ReactNode }) {
  const left = useGlide(x);
  const top = useGlide(y);
  const style = useAnimatedStyle(() => ({ left: left.value, top: top.value }));
  return <Animated.View style={[styles.at, style]}>{children}</Animated.View>;
}

/**
 * A pinned folder opening each of its three ways. The pinned apps are a grid that wraps and grows upwards (PinnedStrip), so
 * inline, the folder's apps come right after it and the ones behind it move to a new row.
 */
export function FolderScene({ playing, way }: SceneProps & { way: 'full' | 'bubbles' | 'inline' }) {
  const { colors } = useLook();
  const step = useSteps(FOLDER_STEPS, playing, 2);
  const open = step === 2;
  const pinned = useDemoApps(5);
  const inside = useDemoApps(way === 'full' ? 8 : 4, 5);
  const inline = open && way === 'inline';
  const full = open && way === 'full';
  const rows = inline ? Math.ceil((pinned.length + inside.length) / 5) : 1;
  /** Where the nth thing in the grid is, now. */
  const cell = (n: number) => ({ x: pinX(n % 5), y: PIN_Y - (rows - 1 - Math.floor(n / 5)) * ROW });
  const folder = cell(FOLDER_AT);
  const from = { x: pinX(FOLDER_AT), y: PIN_Y };
  const spot = (i: number) => {
    if (way === 'full') return { x: pinX(i % 5), y: PANEL.y + 58 + Math.floor(i / 5) * ROW };
    if (way === 'inline') return { x: pinX((FOLDER_AT + 1 + i) % 5), y: PIN_Y - (Math.ceil((pinned.length + inside.length) / 5) - 1 - Math.floor((FOLDER_AT + 1 + i) / 5)) * ROW };
    return { x: PHONE.width / 2 + (i - inside.length / 2) * BUBBLE, y: PIN_Y - 14 - BUBBLE };
  };
  return (
    <>
      <StatusBar />
      <Weather />
      <Names foot={full ? PANEL.y - 6 : FOOT - (rows - 1) * ROW} />
      <Appear on={!full} style={StyleSheet.absoluteFill}>
        {pinned.map((app, i) => {
          if (i === FOLDER_AT) return null;
          const { x, y } = cell(inline && i > FOLDER_AT ? i + inside.length : i);
          return (
            <At key={app.packageName} x={x} y={y}>
              <AppTile app={app} x={x} y={y} />
            </At>
          );
        })}
      </Appear>
      {way === 'bubbles' ? <Appear on={open} style={[StyleSheet.absoluteFill, styles.dim]} /> : null}
      <Appear on={!full} style={StyleSheet.absoluteFill}>
        <At x={folder.x} y={folder.y}>
          <Glass material="tile" radius={14} x={folder.x} y={folder.y} style={[styles.folder, { borderColor: colors.accent }]}>
            <View style={styles.folderIcons}>
              {inside.slice(0, 4).map((app) => (
                <AppIcon key={app.packageName} app={app} size={15} />
              ))}
            </View>
            <T size={9.5}>Play</T>
          </Glass>
        </At>
      </Appear>
      {way === 'full' ? (
        <Appear on={open} dy={16} scale={0.97} style={styles.folderFull}>
          <Glass material="card" radius={24} x={10} y={PANEL.y} style={styles.fill}>
            <View style={styles.folderHead}>
              <T size={19} weight="heavy" style={styles.grow}>
                Play
              </T>
              <X size={19} color={colors.text} />
            </View>
          </Glass>
        </Appear>
      ) : null}
      {inside.map((app, i) => {
        const { x, y } = spot(i);
        const bubble = way === 'bubbles';
        return (
          <Appear
            key={app.packageName}
            on={open}
            dx={bubble ? from.x - x : 0}
            dy={bubble ? from.y - y : 0}
            scale={way === 'full' ? 1 : 0.3}
            late={way === 'inline'}
            spring={bubble ? POP : undefined}
            style={{ position: 'absolute', left: x, top: y }}
          >
            {bubble ? (
              <View style={styles.bubble}>
                <AppIcon app={app} size={46} />
                <T size={10} color="#FFFFFF">
                  {app.label}
                </T>
              </View>
            ) : (
              <AppTile app={app} x={x} y={y} />
            )}
          </Appear>
        );
      })}
      <Bar />
      <Finger x={from.x + 32} y={PIN_Y + 36} down={step === 1} shown={step === 1} />
    </>
  );
}

const TUCK_STEPS = [1100, 200, 650, 1900, 200, 650] as const;

/** Pinned apps waiting under the bar: swipe up for them, down to put them away. */
export function TuckScene({ playing, on }: SceneProps & { on: boolean }) {
  const { colors } = useLook();
  const step = useSteps(TUCK_STEPS, playing && on, on ? 0 : 3);
  const up = !on || step === 2 || step === 3 || step === 4;
  const y = useGlide(up ? 0 : 96);
  const tray = useAnimatedStyle(() => ({ opacity: 1 - y.value / 96, transform: [{ translateY: y.value }] }));
  const handle = useAnimatedStyle(() => ({ opacity: y.value / 96 }));
  const dragging = step === 2 || step === 5;
  return (
    <>
      <StatusBar />
      <Weather />
      <Names foot={up ? FOOT : FOOT + 74} />
      <Animated.View style={[StyleSheet.absoluteFill, tray]}>
        <PinnedRow y={PIN_Y} />
      </Animated.View>
      <Animated.View style={[styles.trayHandle, { backgroundColor: colors.onPageMuted }, handle]} />
      <Bar />
      <Finger x={180} y={step === 2 || step === 3 || step === 4 ? 600 : 690} down={dragging} shown={on && (dragging || step === 1 || step === 4)} />
    </>
  );
}

const LOCK_STEPS = [1100, 130, 130, 130, 1500] as const;

/** Two taps on an empty spot, and the screen goes off. */
export function LockScene({ playing }: SceneProps) {
  const step = useSteps(LOCK_STEPS, playing, 2);
  const off = useGlide(step === 4 ? 1 : 0);
  const dark = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, off.value)) }));
  return (
    <>
      <HomeScene />
      <Finger x={190} y={250} down={step === 1 || step === 3} shown={step >= 1 && step <= 3} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.off, dark]}>
        <Lock size={26} color="#8A8A8E" />
      </Animated.View>
    </>
  );
}

/** A Root card in a small phone. */
export function RootCard({ y, height, title, value, detail, Icon, compact, children }: { y: number; height: number; title: string; value?: string; detail?: string; Icon?: LucideIcon; compact?: boolean; children?: React.ReactNode }) {
  const { colors } = useLook();
  const top = useGlide(y);
  const tall = useGlide(height);
  const box = useAnimatedStyle(() => ({ top: top.value, height: tall.value }));
  return (
    <Animated.View style={[styles.card, box]}>
      <Glass material="card" radius={22} x={10} y={y} style={[styles.fill, { padding: compact ? 12 : 16, gap: compact ? 4 : 8 }]}>
        <View style={styles.cardHead}>
          <T size={compact ? 16 : 20} weight="heavy" style={styles.grow}>
            {title}
          </T>
          {value ? (
            <T size={compact ? 19 : 26} weight="heavy" color={colors.accentText}>
              {value}
            </T>
          ) : null}
          {Icon ? <Icon size={compact ? 17 : 22} color={colors.accentText} /> : null}
        </View>
        {detail ? (
          <T size={compact ? 11 : 12.5} weight="regular" color={colors.textMuted}>
            {detail}
          </T>
        ) : null}
        {children}
      </Glass>
    </Animated.View>
  );
}

export function Tasks({ compact, done = 1 }: { compact?: boolean; done?: number }) {
  const { colors } = useLook();
  return (
    <>
      {['Coffee', 'Sourdough', 'Mangoes'].map((task, i) => (
        <View key={task} style={[styles.task, { height: compact ? 20 : 26 }]}>
          <View style={[styles.tick, i < done ? { backgroundColor: colors.accent, borderColor: colors.accent } : { borderColor: colors.textFaint }]} />
          <T size={compact ? 12 : 13.5} color={i < done ? colors.textFaint : colors.text} style={i < done ? styles.struck : undefined}>
            {task}
          </T>
        </View>
      ))}
    </>
  );
}

/** Root with a few cards on it. */
export function RootScene({ compact, from = 40, weather = true }: { compact?: boolean; from?: number; weather?: boolean }) {
  const gap = compact ? 10 : 16;
  const heights = compact ? [58, 104, 104] : [92, 152, 140];
  const list = from + (weather ? heights[0] + gap : 0);
  return (
    <>
      <StatusBar />
      <Appear on={weather} scale={0.94} style={StyleSheet.absoluteFill}>
        <RootCard y={from} height={heights[0]} title="Today" value="24°" detail="Perth, sunny" compact={compact} />
      </Appear>
      <RootCard y={list} height={heights[1]} title="To do" Icon={ListChecks} compact={compact}>
        <Tasks compact={compact} />
      </RootCard>
      <RootCard y={list + heights[1] + gap} height={heights[2]} title="Screen time" value="2h 31m" compact={compact}>
        <UsageBars compact={compact} />
      </RootCard>
      <Bar hint="Tap to type a command" />
    </>
  );
}

export function UsageBars({ compact }: { compact?: boolean }) {
  const { colors } = useLook();
  const apps = useDemoApps(2, 5);
  return (
    <>
      {apps.map((app, i) => (
        <View key={app.packageName} style={[styles.task, { height: compact ? 22 : 30 }]}>
          <AppIcon app={app} size={compact ? 16 : 21} />
          <View style={[styles.usage, { backgroundColor: colors.borderStrong }]}>
            <View style={[styles.usageBar, { backgroundColor: colors.accent, width: i ? '52%' : '86%' }]} />
          </View>
        </View>
      ))}
    </>
  );
}

const PAGE_STEPS = [1200, 200, 650, 1700, 200, 650] as const;

/** Swiping between Tiles and Root with a card pinned: it stays on screen, or stays behind on Tiles. */
export function StripScene({ playing, everywhere, slim }: SceneProps & { everywhere: boolean; slim: boolean }) {
  const step = useSteps(PAGE_STEPS, playing, 3);
  const root = step === 2 || step === 3 || step === 4;
  const x = useGlide(root ? 0 : -PHONE.width);
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const strip = <Weather slim={slim} />;
  return (
    <>
      <Animated.View style={[styles.pages, row]}>
        <View style={styles.page}>
          <RootScene from={everywhere ? 34 + (slim ? 40 : 54) : 40} weather={false} />
        </View>
        <View style={styles.page}>
          <StatusBar />
          {everywhere ? null : strip}
          <Names />
          <PinnedRow y={PIN_Y} />
          <Bar />
        </View>
      </Animated.View>
      {everywhere ? strip : null}
      <Finger x={root ? 270 : 90} y={470} down={step === 2 || step === 5} shown={step === 1 || step === 2 || step === 4 || step === 5} />
    </>
  );
}

const JUMP_STEPS = [900, 240, 2600] as const;

/** Root's Cards menu, from the left edge: names, or each card as its strip with what it says now. */
export function JumpScene({ playing, strips }: SceneProps & { strips: boolean }) {
  const { colors } = useLook();
  const step = useSteps(JUMP_STEPS, playing, 2);
  const open = step === 2;
  const cards: [string, string, LucideIcon][] = [
    ['Today', '24° Sunny', Moon],
    ['To do', '2 left', ListChecks],
    ['Screen time', '2h 31m', Clock],
    ['Calendar', 'Dentist at 3', CalendarDays],
  ];
  return (
    <>
      <RootScene />
      {/* Its own black or white, not a scrim: in Focus and Sun a scrim leaves the cards showing between the names. */}
      <Appear on={open} style={StyleSheet.absoluteFill}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.backgroundSolid, opacity: 0.86 }]} />
      </Appear>
      {cards.map(([title, detail, Icon], i) => {
        const y = 250 + i * 54;
        return (
          <Appear key={title} on={open} dx={-120 - i * 24} style={[styles.jump, { top: y, width: strips ? 250 : 150 }]}>
            <Glass material="sheet" radius={16} x={14} y={y} style={styles.jumpBody}>
              <Icon size={16} color={colors.accentText} />
              <T size={14} weight="bold">
                {title}
              </T>
              {strips ? (
                <T size={12} weight="regular" color={colors.textMuted}>
                  {detail}
                </T>
              ) : null}
            </Glass>
          </Appear>
        );
      })}
      <Finger x={14} y={340} down={step === 1} shown={step === 1} />
    </>
  );
}

const LIVE_STEPS = [1200, 3000] as const;

/** Music starts, and its card appears along the top by itself (or doesn't). */
export function LiveScene({ playing, on }: SceneProps & { on: boolean }) {
  const step = useSteps(LIVE_STEPS, playing, 1);
  const showing = on && step === 1;
  return (
    <>
      <StatusBar />
      <Weather y={showing ? 84 : 34} />
      <Appear on={showing} dy={-40} spring={POP} style={StyleSheet.absoluteFill}>
        <Strip y={34} title="Midnight City" detail="M83" Icon={Music} bar={0.4} />
      </Appear>
      <Names />
      <PinnedRow y={PIN_Y} />
      <Bar />
    </>
  );
}

const SHADE_STEPS = [1300, 3000] as const;

/** A running timer in Android's notifications. */
export function ShadeScene({ playing, on }: SceneProps & { on: boolean }) {
  const { colors } = useLook();
  const step = useSteps(SHADE_STEPS, playing, 1);
  const down = step === 1;
  return (
    <>
      <RootScene />
      <Appear on={down} style={[StyleSheet.absoluteFill, styles.shade]}>
        <T size={34} weight="regular" color="#FFFFFF" style={styles.shadeTime}>
          10:12
        </T>
      </Appear>
      <Appear on={down && on} dy={-80} style={styles.notice}>
        <Timer size={20} color={colors.accent} />
        <View style={styles.grow}>
          <T size={13} weight="bold" color="#FFFFFF">
            Pasta
          </T>
          <T size={12} weight="regular" color="#B8B8BE">
            4:32 left
          </T>
          <View style={styles.noticeTrack}>
            <View style={[styles.usageBar, { width: '45%', backgroundColor: colors.accent }]} />
          </View>
        </View>
      </Appear>
      <Appear on={down && !on} style={styles.noNotice}>
        <T size={13} color="#B8B8BE">
          No notifications
        </T>
      </Appear>
    </>
  );
}

const GLANCE_STEPS = [1900, 260, 1100, 1900, 1900] as const;

/** At a Glance bringing up one thing after another: a code to copy, a message, a parcel. */
export function GlanceScene({ playing, on = true }: SceneProps & { on?: boolean }) {
  const { colors } = useLook();
  const step = useSteps(GLANCE_STEPS, playing, 0);
  const y = 636;
  const front = step <= 2 ? 0 : step - 2;
  const cards = [
    <GlanceCard key="code" y={y} picture={<View style={[styles.round, { backgroundColor: colors.accent }]}><Lock size={14} color={colors.accentInk} /></View>} code="482913" detail={step === 2 ? 'Copied' : 'Tap to copy'} copied={step === 2} />,
    <GlanceCard key="chat" y={y} picture={<Image source={chatPicture('demo:avatar:2')} style={styles.round} />} title="Alex" detail="Dinner at 7?" />,
    <GlanceCard key="parcel" y={y} picture={<View style={[styles.round, { backgroundColor: colors.accent }]}><Package size={14} color={colors.accentInk} /></View>} title="Out for delivery" detail="Today between 1 and 4 pm" />,
  ];
  const lift = useGlide(on ? 0 : 56);
  const page = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }] }));
  return (
    <>
      <StatusBar />
      <Weather />
      <Animated.View style={[StyleSheet.absoluteFill, page]}>
        <Names foot={FOOT - 62} />
        <PinnedRow y={PIN_Y - 64} />
      </Animated.View>
      {cards.map((card, i) => (
        <Appear key={i} on={on && front === i} dy={i < front ? -30 : 34} scale={0.92} style={StyleSheet.absoluteFill}>
          {card}
        </Appear>
      ))}
      <Bar />
      <Finger x={210} y={y + 24} down={step === 1} shown={on && step === 1} />
    </>
  );
}

const PULL_STEPS = [1000, 260, 900, 3200, 500] as const;
const PULL_FROM = 230;
const PULL_TO = 500;

/** Swiping down on Tiles: frost comes down with your finger, with everything At a Glance has on it, newest at the foot. */
export function PullScene({ playing }: SceneProps) {
  const { colors, theme, accentTone } = useLook();
  const step = useSteps(PULL_STEPS, playing, 3);
  const down = useGlide(step === 2 ? PULL_TO - PULL_FROM : step === 3 ? PHONE.height : 0);
  useShot(step === 0 || step === 1 ? { x: 0.5, y: 0.3, zoom: 1.45 } : step === 2 ? { x: 0.5, y: 0.42, zoom: 1.45 } : step === 3 ? { x: 0.5, y: 0.7, zoom: 1.45 } : { x: 0.5, y: 0.3, zoom: 1.45 });
  const chats: [string, string, number][] = [
    ['Mum', 'Are you coming Sunday?', 0],
    ['Flat 4B', 'On my way back from the shops', 1],
    ['Alex', 'Dinner at 7?', 2],
  ];
  return (
    <>
      <StatusBar />
      <Weather />
      <Names />
      <PinnedRow y={PIN_Y} />
      <Veil down={down} shown edge={isLightTheme(theme, accentTone) ? '#000000' : '#FFFFFF'} shade={colors.backgroundSolid}>
        <T size={29} weight="heavy" onPage style={styles.glanceTitle}>
          At a Glance
        </T>
        <GlanceCard y={316} picture={<View style={[styles.round, { backgroundColor: colors.accent }]}><Package size={14} color={colors.accentInk} /></View>} title="Out for delivery" detail="Today between 1 and 4 pm" />
        {chats.map(([name, text, picture], i) => {
          const y = 384 + i * 106;
          return (
            <View key={name} style={[styles.card, { top: y, height: 96 }]}>
              <Glass material="card" radius={22} x={10} y={y} style={[styles.fill, styles.chat]}>
                <View style={styles.cardHead}>
                  <Image source={chatPicture(`demo:avatar:${picture}`)} style={styles.face} />
                  <View style={styles.grow}>
                    <T size={14} weight="bold">
                      {name}
                    </T>
                    <T size={12} weight="regular" color={colors.textMuted}>
                      {text}
                    </T>
                  </View>
                </View>
                <Glass material="inset" radius={13} style={styles.reply}>
                  <T size={11.5} weight="regular" color={colors.textFaint}>
                    Reply
                  </T>
                </Glass>
              </Glass>
            </View>
          );
        })}
      </Veil>
      <Bar />
      <Finger x={180} y={step === 2 ? PULL_TO : PULL_FROM} down={step === 1 || step === 2} shown={step === 1 || step === 2} />
    </>
  );
}

const ASK_STEPS = [900, 320, 1100, 480, 700, 1100, 2800] as const;
const AT_CAMERA: Shot = { x: 0.5, y: 0.2, zoom: 1.6 };
const AT_ANSWER: Shot = { x: 0.5, y: 0.82, zoom: 1.6 };

/**
 * Swiping down from the camera: it glows, frost follows your finger, and once you let go it sweeps the screen and Leaf
 * Assistant is there. With `pull` off it opens without any of that.
 */
export function AssistantScene({ playing, pull = true }: SceneProps & { pull?: boolean }) {
  const { colors } = useLook();
  const step = useSteps(ASK_STEPS, playing, pull ? 2 : 6);
  const pulling = pull && step === 2;
  const open = step >= 4;
  const down = useGlide(!pull || step < 2 ? 0 : step === 2 ? 210 : PHONE.height + 90);
  useShot(pull && step < 4 ? AT_CAMERA : AT_ANSWER);
  return (
    <>
      <StatusBar />
      <Weather />
      <Names />
      <PinnedRow y={PIN_Y} />
      <Bar />
      {pull ? <Veil down={down} shown={step >= 1 && step < 4} edge={colors.accent} shade={colors.backgroundSolid} /> : null}
      <Appear on={open} style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlayScrim }]} />
      <Appear on={open} dy={260} style={styles.ask}>
        <Glass material="sheet" radius={28} x={0} y={ASK_Y} style={styles.askBody}>
          <View style={[styles.askGrip, { backgroundColor: colors.borderStrong }]} />
          <Glass material="inset" radius={20} style={styles.askField}>
            <Sparkles size={17} color={colors.accentText} />
            <T size={14} color={step >= 5 ? colors.text : colors.textFaint}>
              {step >= 5 ? 'What’s on my shopping list?' : 'Ask Leaf Assistant'}
            </T>
          </Glass>
          <Appear on={step >= 6} dy={14} style={styles.answer}>
            <T size={21} weight="heavy">
              2 things left
            </T>
            <T size={13.5} color={colors.textMuted}>
              Sourdough, Mangoes
            </T>
          </Appear>
        </Glass>
      </Appear>
      {pull ? <CameraDot lit={pulling || step === 3} color={colors.accent} /> : null}
      {pull ? <Finger x={180} y={pulling ? 210 : 36} down={step === 1 || pulling} shown={step === 1 || pulling} /> : null}
    </>
  );
}

const PAUSE_STEPS = [900, 260, 1000, 1000, 1000, 1600] as const;

/** Opening an app with a limit: a pause first, then it's up to you. */
export function PauseScene({ playing }: SceneProps) {
  const { colors } = useLook();
  const step = useSteps(PAUSE_STEPS, playing, 2);
  const instagram = useDemoApps(20).find((app) => app.packageName === 'com.instagram.android');
  const other = useDemoApps(1, 6)[0];
  const app = instagram ?? other;
  const paused = step >= 2;
  const left = 5 - step;
  const x = pinX(3);
  return (
    <>
      <HomeScene />
      <View style={{ position: 'absolute', left: x, top: PIN_Y }}>
        <AppTile app={app} x={x} y={PIN_Y} />
      </View>
      <Appear on={paused} scale={0.9} style={[StyleSheet.absoluteFill, styles.pause, { backgroundColor: colors.backgroundSolid }]}>
        {app ? <AppIcon app={app} size={58} /> : <Hourglass size={50} color={colors.text} />}
        <T size={28} weight="heavy">
          Take a breath
        </T>
        <T size={13.5} weight="regular" color={colors.textMuted}>
          47 min today. Still want in?
        </T>
        <View style={[styles.go, { backgroundColor: left > 0 ? colors.surfaceElevated : colors.accent }]}>
          <T size={14} weight="bold" color={left > 0 ? colors.textMuted : colors.accentInk}>
            {left > 0 ? `Continue in ${left}s` : 'Continue'}
          </T>
        </View>
      </Appear>
      <Finger x={x + 32} y={PIN_Y + 36} down={step === 1} shown={step === 1} />
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1 },
  names: { position: 'absolute', left: 0, right: 0 },
  window: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  at: { position: 'absolute' },
  dim: { backgroundColor: 'rgba(0, 0, 0, 0.35)' },
  folder: { width: TILE.width, height: TILE.height, alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1.5 },
  folderFull: { position: 'absolute', left: 4, top: PANEL.y, width: PHONE.width - 8, height: PANEL.height },
  folderHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 16 },
  bubble: { width: BUBBLE, alignItems: 'center', gap: 6 },
  folderIcons: { width: 34, flexDirection: 'row', flexWrap: 'wrap', gap: 3, justifyContent: 'center' },
  trayHandle: { position: 'absolute', left: 155, top: BAR_Y - 14, width: 50, height: 4, borderRadius: 2 },
  off: { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  card: { position: 'absolute', left: 10, width: PHONE.width - 20 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  task: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tick: { width: 15, height: 15, borderRadius: 8, borderWidth: 1.5 },
  struck: { textDecorationLine: 'line-through' },
  usage: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  usageBar: { height: 4, borderRadius: 2 },
  pages: { ...StyleSheet.absoluteFill, width: PHONE.width * 2, flexDirection: 'row' },
  page: { width: PHONE.width, height: PHONE.height },
  jump: { position: 'absolute', left: 14, height: 44 },
  jumpBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  shade: { backgroundColor: 'rgba(12, 12, 16, 0.86)' },
  shadeTime: { position: 'absolute', left: 24, top: 44 },
  notice: { position: 'absolute', left: 14, right: 14, top: 116, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 24, backgroundColor: '#2A2A30' },
  noticeTrack: { height: 4, borderRadius: 2, marginTop: 8, backgroundColor: '#4A4A52' },
  noNotice: { position: 'absolute', left: 0, right: 0, top: 150, alignItems: 'center' },
  round: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  face: { width: 34, height: 34, borderRadius: 17 },
  chat: { padding: 12, gap: 8 },
  reply: { height: 28, justifyContent: 'center', paddingHorizontal: 14 },
  ask: { position: 'absolute', left: 0, top: ASK_Y, width: PHONE.width, height: PHONE.height - ASK_Y + 30 },
  askBody: { flex: 1, paddingHorizontal: 18, paddingTop: 10 },
  askGrip: { alignSelf: 'center', width: 34, height: 4, borderRadius: 2, marginBottom: 16 },
  askField: { height: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  glanceTitle: { position: 'absolute', left: 20, top: 40 },
  answer: { gap: 4, marginTop: 18 },
  pause: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  go: { marginTop: 18, height: 44, paddingHorizontal: 26, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
