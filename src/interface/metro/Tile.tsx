import { Image } from 'expo-image';
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { registerDropTarget, useDragStore, type DragSource } from '@/drag/dragStore';
import { useAppDragGesture } from '@/drag/useAppDragGesture';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { useIconEpoch } from '@/hooks/useIconEpoch';
import { ROOM_FOR_TEXT, type TileSize } from '@/interface/metro/grid';
import { TileLayer } from '@/interface/metro/tileLayer';
import { useMetroStore } from '@/interface/metro/store';
import { joinTurns } from '@/interface/metro/tileFeed';
import { useTilePaint, type MetroTileStyle, type TilePaint } from '@/interface/metro/tilePaint';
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
  /** Member key: seeds its colour when it has no icon. */
  tileKey: string;
  /** The icon it takes its colour from (Tile colours: Mixed). */
  colourUri?: string | null;
  /** Turns more often than the rest. */
  lead?: boolean;
  size: TileSize;
  width: number;
  height: number;
  tileStyle?: MetroTileStyle;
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
export function TileFrame({ tileKey, colourUri = null, lead = false, size, width, height, tileStyle = 'classic', faces, freshKey = 0, onFace, progress, onPress, onLongPress }: TileFrameProps) {
  const colors = useColors();
  const paint = useTilePaint(tileKey, tileStyle, colourUri);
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
          <Faces lead={lead} faces={faces} freshKey={freshKey} onFace={onFace} paint={paint} size={size} width={width} height={height} />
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

interface FacesProps extends FaceProps {
  lead: boolean;
  faces: TileFace[];
  freshKey: number;
  onFace?: (index: number) => void;
}

/** One face, or - only while the tile is turning - two: the one leaving and the one arriving. */
function Faces({ lead, faces, freshKey, onFace, paint, ...box }: FacesProps) {
  const live = useMetroStore((state) => state.liveTiles);
  const count = live ? faces.length : 1;
  const viewRef = useRef<View>(null);

  /** `n` counts turns; `from` is the face being turned away from, null at rest. */
  const [at, setAt] = useState<{ n: number; face: number; from: number | null }>({ n: 0, face: 0, from: null });
  const [seen, setSeen] = useState(freshKey);
  if (at.face >= count) {
    // The face it was on has gone.
    setAt({ n: at.n, face: 0, from: null });
  } else if (freshKey !== seen) {
    // Something new: turn to it now, and carry on from there.
    setSeen(freshKey);
    if (freshKey > seen && count > 1 && at.face !== 1) setAt({ n: at.n + 1, face: 1, from: at.face });
  }
  useEffect(() => onFace?.(at.face), [at.face, onFace]);

  useEffect(() => {
    if (count < 2) return;
    return joinTurns({
      lead,
      view: () => viewRef.current,
      turn: () => setAt((now) => (now.from !== null ? now : { n: now.n + 1, face: (now.face + 1) % count, from: now.face })),
    });
  }, [count, lead]);

  const turn = useSharedValue(at.n);
  const isTurning = at.from !== null;
  useEffect(() => {
    if (!isTurning) return;
    turn.value = withTiming(at.n, { duration: TURN_MS, easing: Easing.inOut(Easing.cubic) });
    // A timer, not the animation's callback: one lost to leaving Leaf mustn't leave the tile half turned.
    const timer = setTimeout(() => {
      turn.value = at.n;
      setAt((now) => (now.n === at.n ? { ...now, from: null } : now));
    }, TURN_MS + 60);
    return () => clearTimeout(timer);
  }, [at.n, isTurning, turn]);

  // Never live: nothing to animate.
  if (count === 1 && at.n === 0) {
    return (
      <View style={styles.clip}>
        <TileFill paint={paint} />
        {faces[0].render({ paint, ...box })}
      </View>
    );
  }
  const sides = at.from !== null ? [{ n: at.n - 1, face: at.from }, { n: at.n, face: at.face }] : [{ n: at.n, face: at.face }];
  return (
    <View ref={viewRef} collapsable={false} style={paint.cutout ? styles.clip : styles.fill}>
      {paint.cutout ? <TileFill paint={paint} /> : null}
      {/* Keyed by turn, so the face that arrives is the one that stays. */}
      {sides.map(({ n, face }) => (
        <Side key={n} n={n} turn={turn} turning={isTurning} slide={paint.cutout} height={box.height}>
          {paint.cutout ? null : <TileFill paint={paint} />}
          {(faces[face] ?? faces[0]).render({ paint, ...box })}
        </Side>
      ))}
    </View>
  );
}

/** One side of a tile: face up when `turn` reaches `n`, arriving before that and leaving after. */
function Side({ n, turn, turning, slide, height, children }: { n: number; turn: SharedValue<number>; turning: boolean; slide: boolean; height: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const away = turning ? turn.value - n : 0;
    if (slide) return { opacity: 1, transform: [{ translateY: -away * height }] };
    return {
      opacity: Math.abs(away) < 0.5 ? 1 : 0,
      transform: [{ perspective: 900 }, { rotateX: `${away * 180}deg` }],
    };
  }, [turning, n, slide, height]);
  return (
    // While it turns it's drawn once and spun as a picture.
    <Animated.View renderToHardwareTextureAndroid={turning} style={[StyleSheet.absoluteFill, styles.clip, style]}>
      {children}
    </Animated.View>
  );
}

// --- Faces ---

const pad = (size: TileSize) => (size === 'small' ? 7 : 10);
/** Tiles this tall have a name along the bottom, under their words. */
const ROOM_FOR_FOOT = 120;
const FOOT_ROOM = 24;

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
  // One row high, a tile is all message: whose it is goes on the other side, not over the words.
  const roomy = height >= ROOM_FOR_FOOT;
  const heading = title || (roomy ? '' : from);
  const titleSize = large ? 22 : roomy ? 17 : small ? 13 : 15;
  const titleLine = Math.round(titleSize * 1.3);
  const titleLines = roomy && !large ? 2 : 1;
  const bodySize = roomy ? 15 : small ? 12 : 14;
  const bodyLine = Math.round(bodySize * 1.3);
  const lines = Math.max(1, Math.floor((height - 2 * pad(size) - (roomy ? FOOT_ROOM : 0) - (heading ? titleLine * titleLines : 0)) / bodyLine));
  return (
    <View style={[styles.fill, { padding: pad(size) }]}>
      {heading ? (
        <View style={styles.heading}>
          <Text
            style={[styles.headingText, { color: paint.ink, fontFamily: large ? fonts.light : fonts.semibold, fontSize: titleSize, lineHeight: titleLine }]}
            numberOfLines={titleLines}
          >
            {heading}
          </Text>
          {!roomy && badge > 1 ? <Text style={[styles.count, { color: paint.ink, fontFamily: fonts.semibold }]}>{badge}</Text> : null}
        </View>
      ) : null}
      {text ? (
        <Text style={[styles.body, { color: paint.inkMuted, fontFamily: fonts.regular, fontSize: bodySize, lineHeight: bodyLine }]} numberOfLines={lines}>
          {text}
        </Text>
      ) : null}
      {roomy ? (
        <View style={[styles.foot, { left: pad(size), right: pad(size) }]}>
          <Text style={[styles.label, { color: paint.ink, fontFamily: fonts.medium }]} numberOfLines={1}>
            {from}
          </Text>
          {badge > 0 ? <Text style={[styles.count, { color: paint.ink, fontFamily: fonts.semibold }]}>{badge}</Text> : null}
        </View>
      ) : null}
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
  const layer = useContext(TileLayer);
  const lifted = useDragStore((state) => state.drag?.pkg === tileKey);
  const targeted = useDragStore((state) => state.hover === targetId && state.drag?.pkg !== tileKey);
  const bounceStyle = useBounceStyle(`app:${tileKey}`);
  const viewRef = useRef<View | null>(null);
  const setView = useCallback(
    (view: View | null) => {
      registerDropTarget(targetId, layer ? view : null, layer?.tile ?? 0);
      if (packageName) registerAppTile(packageName, view, viewRef.current);
      viewRef.current = view;
    },
    [targetId, packageName, layer],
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
  heading: {
    flexDirection: 'row',
    gap: 6,
  },
  headingText: {
    flex: 1,
    includeFontPadding: false,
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
    includeFontPadding: false,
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
