import { Image } from 'expo-image';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { homePage, homeScroll } from '@/data/homeMotion';
import { useMetroStore } from '@/interface/metro/store';

/** Extra picture, as a share of the screen's width, that the pages drift across. */
const DRIFT = 0.26;
/** The most it rises as Tiles scrolls, and how much of the scroll it follows. */
const RISE = 90;
const RISE_RATE = 0.12;

/** Your wallpaper, wider than the screen: it drifts a little as you swipe between pages, and rises as you scroll. */
export function MetroBackdrop({ uri }: { uri: string }) {
  const { width, height } = useWindowDimensions();
  const parallax = useMetroStore((state) => state.parallax);
  const style = useAnimatedStyle(() => {
    if (!parallax) return { transform: [{ translateX: 0 }, { translateY: 0 }] };
    const across = Math.min(1, Math.max(0, homePage.value / 2));
    // Scrolling belongs to Tiles: it eases off as you leave for another page.
    const onTiles = Math.max(0, 1 - Math.abs(homePage.value - 1));
    return {
      transform: [{ translateX: -across * width * DRIFT }, { translateY: -Math.min(RISE, Math.max(0, homeScroll.value) * RISE_RATE) * onTiles }],
    };
  });
  return (
    <Animated.View style={[styles.picture, parallax ? { width: width * (1 + DRIFT), height: height + RISE } : { width, height }, style]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  picture: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});
