import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { GlanceCard, goToMediaCard, showListing, StripCard } from '@/components/pinned/GlanceStrip';
import { PageId } from '@/consts/pages';
import { usePagerGesture } from '@/context/PagerGestureContext';
import { useMessagesStore } from '@/data/messagesStore';
import { useUiStore } from '@/data/uiStore';
import { dismissGlance, glanceSig, useDismissed } from '@/glance/dismissed';
import type { GlanceItem } from '@/glance/sources';
import { useGlanceItems } from '@/glance/useGlanceItems';
import { useFontFamily } from '@/hooks/useFontFamily';
import { TILE_GAP } from '@/interface/metro/grid';
import { TileFrame, type FaceProps, type TileFace } from '@/interface/metro/Tile';
import { fractionOf } from '@/interface/metro/tiles';
import { chatPicture } from '@/native/notifications';
import { haptics } from '@/utils/haptics';

/** Dragged this far right (px), or flicked this fast, a glance goes. As on Ratio's card. */
const DISMISS_PX = 90;
const DISMISS_FLICK = 800;
const FADE_PX = 220;
const BACK = { duration: 420, dampingRatio: 0.9 };

/**
 * At a Glance, the Metro way: one long live tile across the top of Tiles, turning through what matters now.
 * Tap: it opens out in place (reply, player, buttons). Swipe right: dismissed. Hold, or pull the page down: the whole list.
 */
export function GlanceTile({ width, height }: { width: number; height: number }) {
  const paneOpen = useMessagesStore((state) => state.open);
  const all = useGlanceItems(!paneOpen);
  const dismissed = useDismissed((state) => state.sigs);
  const items = useMemo(() => all.filter((item) => !dismissed.includes(glanceSig(item))), [all, dismissed]);
  const [face, setFace] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = items.find((item) => item.id === openId);
  const shown = opened ?? items[face] ?? items[0];
  const close = useCallback(() => setOpenId(null), []);

  // Back folds it up again, and so does leaving the page.
  const isOpen = !!opened;
  useEffect(() => {
    if (!isOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpenId(null);
      return true;
    });
    const stop = useUiStore.subscribe((state, before) => {
      if (state.nearPage !== before.nearPage && state.nearPage !== PageId.Tiles) setOpenId(null);
    });
    return () => {
      sub.remove();
      stop();
    };
  }, [isOpen]);

  const faces = useMemo(
    () =>
      items.map(
        (item): TileFace => ({
          key: item.id,
          render: (props) => <GlanceFace item={item} more={items.length - 1} {...props} />,
        }),
      ),
    [items],
  );

  if (!shown) return null;
  return (
    <Dismissable gone={dismissed} onDismiss={() => dismissGlance(shown)}>
      {opened ? (
        opened.chat ? (
          <StripCard chat={opened.chat} count={1} open onToggle={close} />
        ) : (
          <GlanceCard item={opened} open onToggle={close} />
        )
      ) : (
        <TileFrame
          tileKey="glance"
          lead
          tileStyle="quiet"
          size="wide"
          width={width}
          height={height}
          faces={faces}
          onFace={setFace}
          progress={shown.live ? fractionOf(shown.live) : null}
          onPress={() => {
            haptics.step();
            setOpenId(shown.id);
          }}
          onLongPress={shown.media ? goToMediaCard : showListing}
        />
      )}
    </Dismissable>
  );
}

/** Swipe right and it goes. A swipe left still turns the page. */
function Dismissable({ gone, onDismiss, children }: { gone: string[]; onDismiss: () => void; children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const pager = usePagerGesture();
  const x = useSharedValue(0);
  // The dismissed one has left the list: what's shown now is the next, back at rest.
  useEffect(() => {
    x.value = 0;
  }, [gone, x]);
  const dismiss = () => {
    haptics.step();
    onDismiss();
  };
  let pan = Gesture.Pan()
    .activeOffsetX(14)
    .failOffsetX(-14)
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      x.value = Math.max(0, e.translationX);
    })
    .onEnd((e) => {
      if (e.translationX > DISMISS_PX || e.velocityX > DISMISS_FLICK) {
        x.value = withTiming(width, { duration: 180 }, (done) => {
          if (done) runOnJS(dismiss)();
        });
      }
    })
    .onFinalize((e, success) => {
      if (!success || (e.translationX <= DISMISS_PX && e.velocityX <= DISMISS_FLICK)) x.value = withSpring(0, BACK);
    });
  if (pager) pan = pan.blocksExternalGesture(pager);
  const style = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, x.value / FADE_PX), transform: [{ translateX: x.value }] }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.tile, style]}>{children}</Animated.View>
    </GestureDetector>
  );
}

/** A picture or symbol filling the tile's left end, then what it says. A code is set large, to be read across a room. */
function GlanceFace({ item, more, paint, height }: FaceProps & { item: GlanceItem; more: number }) {
  const fonts = useFontFamily();
  const { chat, media, Icon } = item;
  // Pictures of someone or something run edge to edge; an app's icon keeps its own shape, with room around it.
  const picture = chat?.iconUri ? chatPicture(chat.iconUri) : media?.artUri ? { uri: media.artUri } : null;
  const symbol = height * 0.46;
  const text = item.text ?? chat?.messages[chat.messages.length - 1]?.text;
  return (
    <View style={styles.face}>
      <View style={[styles.art, { width: height, height }]}>
        {picture ? (
          <Image source={picture} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} />
        ) : item.iconUri ? (
          <Image source={{ uri: item.iconUri }} style={{ width: symbol, height: symbol }} contentFit="contain" transition={0} />
        ) : (
          <Icon size={symbol} color={paint.ink} />
        )}
      </View>
      <View style={styles.words}>
        {item.code ? (
          <Text style={[styles.code, { color: paint.ink, fontFamily: fonts.light }]} numberOfLines={1} adjustsFontSizeToFit>
            {item.code}
          </Text>
        ) : (
          <Text style={[styles.title, { color: paint.ink, fontFamily: fonts.light }]} numberOfLines={1}>
            {item.title}
          </Text>
        )}
        {text ? (
          <Text style={[styles.text, { color: paint.inkMuted, fontFamily: fonts.regular }]} numberOfLines={item.code ? 1 : 2}>
            {text}
          </Text>
        ) : null}
      </View>
      {more > 0 ? <Text style={[styles.more, { color: paint.inkMuted, fontFamily: fonts.semibold }]}>{`+${more}`}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    marginBottom: TILE_GAP,
  },
  face: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  art: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  words: {
    flex: 1,
    paddingLeft: 12,
    paddingRight: 36,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    includeFontPadding: false,
  },
  code: {
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: 4,
    includeFontPadding: false,
  },
  text: {
    fontSize: 15,
    lineHeight: 19,
  },
  more: {
    position: 'absolute',
    right: 10,
    top: 7,
    fontSize: 13,
  },
});
