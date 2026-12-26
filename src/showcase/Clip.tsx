import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Camera, WHOLE, type Shot } from '@/showcase/Camera';
import { CLIPS, type ClipId } from '@/showcase/clips';
import { PhoneFrame } from '@/showcase/MiniPhone';

/** Air either side of the picture, once it has come in close. */
const SIDE = 14;

/**
 * A recording of Leaf or LeafDesk, looping without sound in its frame, with the camera moving in on what's happening. Only
 * plays while `playing`; with motion turned down in Android it's a still picture.
 */
export function Clip({ id, playing, viewWidth, viewHeight, fill = false }: { id: ClipId; playing: boolean; viewWidth: number; viewHeight: number; /** To the edges of what it's in, which has a frame already. */ fill?: boolean }) {
  const clip = CLIPS[id];
  const calm = useReducedMotion();
  const [started, setStarted] = useState(false);
  const [now, setNow] = useState(0);
  const shown = useSharedValue(0);
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  const player = useVideoPlayer(clip.video, (p) => {
    p.loop = true;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
    p.keepScreenOnWhilePlaying = false;
    p.timeUpdateEventInterval = 0.1;
  });
  // Which shot it's up to, not the time itself, so it only draws again when the camera has somewhere to go.
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    let at = 0;
    clip.shots.forEach((shot, i) => {
      if (currentTime >= shot.at) at = i;
    });
    setNow(at);
  });
  useEffect(() => {
    if (playing && !calm) {
      player.play();
      return;
    }
    player.pause();
  }, [playing, calm, player]);

  const phone = clip.frame === 'phone';
  const room = fill ? viewWidth : viewWidth - SIDE * 2;
  // As big as fits, leaving some air around it.
  const height = fill ? viewWidth / clip.ratio : phone ? Math.min(viewHeight - 16, (room - 24) / clip.ratio) : Math.min(viewHeight - 16, room / clip.ratio);
  const width = height * clip.ratio;
  const to: Shot = started ? clip.shots[now] : WHOLE;
  // A phone only comes as close as its whole width allows, so nothing at the sides is lost.
  const shot = phone ? { ...to, zoom: Math.min(to.zoom, (room / width) * 1.05) } : to;
  const film = (
    <>
      <Image source={clip.still} style={StyleSheet.absoluteFill} contentFit="cover" />
      {calm ? null : (
        <Animated.View style={[StyleSheet.absoluteFill, fade]}>
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            nativeControls={false}
            // A texture can be scaled, clipped and drawn over; the default surface can't.
            surfaceType="textureView"
            onFirstFrameRender={() => {
              shown.value = withTiming(1, { duration: 260 });
              setStarted(true);
            }}
          />
        </Animated.View>
      )}
    </>
  );
  return (
    <View style={{ width: viewWidth, alignItems: 'center' }} accessible accessibilityLabel={clip.label} importantForAccessibility="yes">
      <Camera shot={shot} width={width} height={height} viewWidth={room} viewHeight={viewHeight} edge="round">
        {phone ? (
          <PhoneFrame width={width} height={height} whole>
            {film}
          </PhoneFrame>
        ) : (
          <View style={fill ? styles.fill : styles.window}>{film}</View>
        )}
      </Camera>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  window: { flex: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: '#000', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255, 255, 255, 0.25)' },
});
