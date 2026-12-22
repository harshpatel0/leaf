import { Image } from 'expo-image';
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import type { TileStyle } from '@/data/tilesStore';
import { registerDropTarget, useDragStore, type DragSource } from '@/drag/dragStore';
import { useAppDragGesture } from '@/drag/useAppDragGesture';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useIconEpoch } from '@/hooks/useIconEpoch';
import { ROOM_FOR_TEXT, type TileSize } from '@/interface/metro/grid';
import { useMetroStore } from '@/interface/metro/store';
import { currentBeat, useLiveFace } from '@/interface/metro/tileFeed';
import { useTilePaint, type TilePaint } from '@/interface/metro/tilePaint';
import { useBounceStyle } from '@/launch/bounce';
import { registerAppTile } from '@/launch/launchStore';
import { BlurActiveContext, Cutout } from '@/ui/Surface';

const TILT_DEG = 9;
const TURN_MS = 620;

/** What a tile's face is drawn with. */
export interface FaceProps {
  paint: TilePaint;
  size: TileSize;
  width: number;
  height: number;
}

export interface TileFace {
  key: string;
  render: (props: FaceProps) => ReactNode;
}

export interface TileFrameProps {
  /** Member key: seeds its colour and when it turns. */
  tileKey: string;
  size: TileSize;
  width: number;
  height: number;
  tileStyle?: TileStyle;
  /** The first is its resting face; with more, the tile is live and turns through them. */
  faces: TileFace[];
  /** Changes when something new arrives: the tile turns straight to its news. */
  freshKey?: number;
  /** Told which face is up, as it turns. */
  onFace?: (index: number) => void;
  /** 0-1 along its bottom edge. */
  progress?: number | null;
  onPress?: () => void;
  onLongPress?: () => void;
}

/**
 * A Metro tile: flat, square, tilting away from your finger, turning over through its faces when it's live.
 * Coloured tiles flip whole; cutouts keep their window still while the faces slide through it.
 */
export function TileFrame({ tileKey, size, width, height, tileStyle = 'classic', faces, freshKey = 0, onFace, progress, onPress, onLongPress }: TileFrameProps) {
  const colors = useColors();
  const paint = useTilePaint(tileKey, tileStyle);
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const push = useSharedValue(1);
  const tiltStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 800 }, { rotateX: `${tiltX.value}deg` }, { rotateY: `${tiltY.value}deg` }, { scale: push.value }],
  }));

  const pressIn = (e: GestureResponderEvent) => {
    // Pushed down where it's touched: -1 to 1 from its middle.
    const dx = Math.max(-1, Math.min(1, (e.nativeEvent.locationX / width) * 2 - 1));
    const dy = Math.max(-1, Math.min(1, (e.nativeEvent.locationY / height) * 2 - 1));
    tiltX.value = withTiming(-dy * TILT_DEG, { duration: 90 });
    tiltY.value = withTiming(dx * TILT_DEG, { duration: 90 });
    push.value = withTiming(0.965, { duration: 90 });
  };
  const pressOut = () => {
    const back = { damping: 14, stiffness: 260, mass: 0.6 };
    tiltX.value = withSpring(0, back);
    tiltY.value = withSpring(0, back);
    push.value = withSpring(1, back);
  };

  return (
    <Animated.View style={[{ width, height }, tiltStyle]}>
      <Pressable
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        onPressIn={pressIn}
        onPressOut={pressOut}
        accessibilityRole="button"
        style={styles.fill}
      >
        {/* Touches land on the tile itself, so the tilt knows where. */}
        <View pointerEvents="none" style={styles.fill}>
          <Faces tileKey={tileKey} faces={faces} freshKey={freshKey} onFace={onFace} paint={paint} size={size} width={width} height={height} />
          {progress != null ? (
            <View style={[styles.progress, { backgroundColor: 'rgba(0, 0, 0, 0.25)' }]}>
              <View style={[styles.progressFill, { width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`, backgroundColor: paint.cutout ? colors.accent : paint.ink }]} />
            </View>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

function TileFill({ paint }: { paint: TilePaint }) {
  const active = useContext(BlurActiveContext);
  return (
    <>
      {paint.cutout ? <Cutout active={active} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: paint.color }]} />
    </>
  );
}

function Faces({ tileKey, faces, freshKey, onFace, paint, ...box }: { tileKey: string; faces: TileFace[]; freshKey: number; onFace?: (index: number) => void } & FaceProps) {
  const live = useMetroStore((state) => state.liveTiles);
  const count = live ? faces.length : 1;

  // Something new: turn to it now, and carry on from there.
  const [origin, setOrigin] = useState<{ beat: number; face: number } | null>(null);
  const [seen, setSeen] = useState(freshKey);
  if (freshKey !== seen) {
    setSeen(freshKey);
    if (freshKey > seen) setOrigin({ beat: currentBeat(), face: 1 });
  }
  const face = useLiveFace(count, tileKey, origin);
  useEffect(() => onFace?.(face), [face, onFace]);

  // Two sides, used in turn: the new face goes on the hidden one, then the tile turns to it.
  const [turned, setTurned] = useState({ turns: 0, sides: [face, face] });
  if (turned.sides[turned.turns % 2] !== face) {
    const turns = turned.turns + 1;
    setTurned({ turns, sides: turns % 2 ? [turned.sides[0], face] : [face, turned.sides[1]] });
  }
  const turn = useSharedValue(turned.turns);
  useEffect(() => {
    turn.value = withTiming(turned.turns, { duration: TURN_MS, easing: Easing.inOut(Easing.cubic) });
  }, [turned.turns, turn]);

  const draw = (index: number) => (faces[index] ?? faces[0]).render({ paint, ...box });
  if (count === 1 && turned.turns === 0) {
    return (
      <View style={styles.clip}>
        <TileFill paint={paint} />
        {draw(0)}
      </View>
    );
  }
  return (
    <View style={paint.cutout ? styles.clip : styles.fill}>
      {paint.cutout ? <TileFill paint={paint} /> : null}
      {[0, 1].map((side) => (
        <Side key={side} side={side} turn={turn} slide={paint.cutout} height={box.height}>
          {paint.cutout ? null : <TileFill paint={paint} />}
          {draw(turned.sides[side])}
        </Side>
      ))}
    </View>
  );
}

/** One side of a turning tile. `turn` counts turns: side 0 is up on even ones, side 1 on odd. */
function Side({ side, turn, slide, height, children }: { side: number; turn: SharedValue<number>; slide: boolean; height: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const part = turn.value - Math.floor(turn.value);
    const leaving = Math.floor(turn.value) % 2 === side;
    if (slide) {
      return {
        opacity: leaving || part > 0 ? 1 : 0,
        transform: [{ translateY: leaving ? -part * height : (1 - part) * height }],
      };
    }
    return {
      opacity: leaving === part < 0.5 ? 1 : 0,
      transform: [{ perspective: 900 }, { rotateX: `${leaving ? part * 180 : (part - 1) * 180}deg` }],
    };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, styles.clip, style]}>{children}</Animated.View>;
}

// --- Faces ---

const pad = (size: TileSize) => (size === 'small' ? 7 : 10);

/** The resting face: icon in the middle, name along the bottom, how many notifications in the corner. */
export function iconFace(props: { label: string; iconUri: string | null; caption?: string; badge?: number; art?: ReactNode }): TileFace {
  return { key: 'icon', render: (face) => <IconFace {...props} {...face} /> };
}

function IconFace({ label, iconUri, caption, badge = 0, art, paint, size, width, height }: FaceProps & Parameters<typeof iconFace>[0]) {
  const fonts = useFontFamily();
  const iconEpoch = useIconEpoch();
  const small = size === 'small';
  const named = width >= ROOM_FOR_TEXT;
  const side = Math.min(width, height) * (named ? 0.44 : 0.56);
  return (
    <View style={[styles.fill, styles.center, named && height < 120 && styles.overName]}>
      {art ??
        (iconUri ? (
          <Image key={iconEpoch} source={{ uri: iconUri }} style={{ width: side, height: side }} contentFit="contain" cachePolicy="memory-disk" recyclingKey={iconUri} transition={0} />
        ) : (
          <Text style={{ color: paint.ink, fontFamily: fonts.light, fontSize: side * 0.8 }}>{label.charAt(0).toUpperCase()}</Text>
        ))}
      {named ? (
        <View style={[styles.foot, small && styles.footSmall, { left: pad(size), right: pad(size) }]}>
          <Text style={[styles.label, small && styles.labelSmall, { color: paint.ink, fontFamily: fonts.medium }]} numberOfLines={1}>
            {label}
          </Text>
          {caption && !small ? <Text style={[styles.caption, { color: paint.inkMuted, fontFamily: fonts.regular }]}>{caption}</Text> : null}
        </View>
      ) : null}
      {badge > 0 ? (
        <Text style={[small ? styles.badgeSmall : styles.badge, { color: paint.ink, fontFamily: fonts.semibold }]}>{badge > 99 ? '99+' : badge}</Text>
      ) : null}
    </View>
  );
}

/** Something to read: a notification, what's playing, a card's one-line summary. */
export function textFace(props: { key: string; title: string; text: string; from: string; badge?: number }): TileFace {
  return { key: props.key, render: (face) => <TextFace title={props.title} text={props.text} from={props.from} badge={props.badge} {...face} /> };
}

function TextFace({ title, text, from, badge = 0, paint, size, height }: FaceProps & { title: string; text: string; from: string; badge?: number }) {
  const fonts = useFontFamily();
  const small = size === 'small';
  const large = size === 'large';
  const titleSize = large ? 20 : small ? 12 : 14;
  const lineHeight = small ? 14 : 17;
  // A small tile is all message: its icon and name are on the other side.
  const lines = Math.max(1, Math.floor((height - 2 * pad(size) - (small ? 0 : 18) - titleSize * 1.4) / lineHeight));
  return (
    <View style={[styles.fill, { padding: pad(size) }]}>
      {title ? (
        <Text style={{ color: paint.ink, fontFamily: large ? fonts.light : fonts.semibold, fontSize: titleSize }} numberOfLines={1}>
          {title}
        </Text>
      ) : null}
      {text ? (
        <Text style={[styles.body, small && styles.bodySmall, { color: paint.inkMuted, fontFamily: fonts.regular }]} numberOfLines={lines}>
          {text}
        </Text>
      ) : null}
      {small ? null : (
        <View style={[styles.foot, { left: pad(size), right: pad(size) }]}>
          <Text style={[styles.label, { color: paint.ink, fontFamily: fonts.medium }]} numberOfLines={1}>
            {from}
          </Text>
          {badge > 0 ? <Text style={[styles.count, { color: paint.ink, fontFamily: fonts.semibold }]}>{badge}</Text> : null}
        </View>
      )}
    </View>
  );
}

/** A picture filling the tile, with its words along the bottom (album art). */
export function pictureFace(props: { key: string; uri: string; title: string; text: string | null }): TileFace {
  return { key: props.key, render: (face) => <PictureFace {...props} {...face} /> };
}

function PictureFace({ uri, title, text, size }: FaceProps & { uri: string; title: string; text: string | null }) {
  const fonts = useFontFamily();
  return (
    <View style={styles.fill}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} />
      {size === 'small' ? null : (
        <View style={[styles.pictureText, { paddingHorizontal: pad(size) }]}>
          <Text style={[styles.label, { color: '#FFFFFF', fontFamily: fonts.semibold }]} numberOfLines={1}>
            {title}
          </Text>
          {text ? (
            <Text style={[styles.pictureSub, { fontFamily: fonts.regular }]} numberOfLines={1}>
              {text}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

// --- A tile you can hold and move ---

/** A tile that lives in a drawer or on the start grid: hold for its sheet, hold and move to drag it. */
export function MovableTile({
  label,
  iconUri,
  source,
  targetId,
  packageName,
  onPress,
  ...frame
}: Omit<TileFrameProps, 'onPress' | 'onLongPress'> & {
  label: string;
  iconUri: string | null;
  source: DragSource;
  /** Drop-target id: `pinned:<key>`, `cell:<drawer>:<key>`, or `folder:<id>`. */
  targetId: string;
  /** For an app's own tile: the spot it opens from and closes back into. */
  packageName?: string;
  onPress: (view: View | null) => void;
}) {
  const colors = useColors();
  const { tileKey, width, height } = frame;
  const lifted = useDragStore((state) => state.drag?.pkg === tileKey);
  const targeted = useDragStore((state) => state.hover === targetId && state.drag?.pkg !== tileKey);
  const bounceStyle = useBounceStyle(`app:${tileKey}`);
  const viewRef = useRef<View | null>(null);
  const setView = useCallback(
    (view: View | null) => {
      registerDropTarget(targetId, view, 1);
      if (packageName) registerAppTile(packageName, view, viewRef.current);
      viewRef.current = view;
    },
    [targetId, packageName],
  );
  const gesture = useAppDragGesture({ pkg: tileKey, label, iconUri, source, width, height });

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View ref={setView} collapsable={false} style={[{ width, height }, lifted && styles.lifted, bounceStyle]}>
        <TileFrame {...frame} onPress={() => onPress(viewRef.current)} />
        {targeted ? <View pointerEvents="none" style={[styles.target, { borderColor: colors.text }]} /> : null}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  clip: {
    flex: 1,
    overflow: 'hidden',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  foot: {
    position: 'absolute',
    bottom: 7,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  footSmall: {
    bottom: 5,
  },
  /** Lifts the icon clear of the name on short tiles. */
  overName: {
    paddingBottom: 14,
  },
  labelSmall: {
    fontSize: 11,
  },
  bodySmall: {
    fontSize: 11,
    lineHeight: 14,
    marginTop: 0,
  },
  label: {
    flex: 1,
    fontSize: 13,
  },
  caption: {
    fontSize: 11,
  },
  count: {
    fontSize: 14,
  },
  badge: {
    position: 'absolute',
    right: 10,
    top: 6,
    fontSize: 20,
  },
  badgeSmall: {
    position: 'absolute',
    right: 7,
    top: 3,
    fontSize: 14,
  },
  body: {
    fontSize: 13,
    lineHeight: 17,
    marginTop: 2,
  },
  pictureText: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingVertical: 7,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  pictureSub: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.8)',
  },
  progress: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 4,
  },
  progressFill: {
    height: 4,
  },
  lifted: {
    opacity: 0.3,
  },
  target: {
    ...StyleSheet.absoluteFill,
    borderWidth: 3,
  },
});
