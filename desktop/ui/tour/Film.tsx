import { createElement, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { Camera, WHOLE } from '@/showcase/Camera';

import { FILMS, type FilmId, type FilmSource } from './clips';

/** Bundled files are their addresses here, not a number as on a phone. A picture's comes with its size. */
const addressOf = (file: unknown) => (typeof file === 'string' ? file : (file as { uri: string }).uri);
const OFTEN = 100;

/**
 * A recording of LeafDesk, looping without sound, with the camera moving in on what's happening. It's a still picture for
 * someone who'd rather have less motion, and where the system can't play it.
 */
export function Film({ id, playing, width, height }: { id: FilmId; playing: boolean; width: number; height: number }) {
  const { video, still, label, shots }: FilmSource = FILMS[id];
  const calm = useReducedMotion();
  const film = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string>();
  /** Which shot it's up to. Null until it's really playing. */
  const [now, setNow] = useState<number | null>(null);

  // All of it first: LeafDesk's own files can't be asked for in parts, which going back to the start needs.
  useEffect(() => {
    let here = true;
    let made: string | undefined;
    fetch(addressOf(video)).then((file) => file.blob()).then(
      (all) => {
        if (here) setSrc((made = URL.createObjectURL(all)));
      },
      () => {},
    );
    return () => {
      here = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [video]);

  useEffect(() => {
    const on = film.current;
    if (!on || !src || !playing || calm) return;
    // Each time you come to it, from the start.
    on.currentTime = 0;
    // Not every Linux has what it takes: then the picture stays, and so does the camera.
    on.play().catch(() => {});
    const look = setInterval(() => {
      if (on.currentTime > 0) setNow(shots.findLastIndex((shot) => on.currentTime >= shot.at));
    }, OFTEN);
    return () => {
      clearInterval(look);
      on.pause();
      setNow(null);
    };
  }, [src, playing, calm, shots]);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Camera shot={now === null ? WHOLE : shots[now]} width={width} height={height} viewWidth={width} viewHeight={height} edge="round">
        {createElement('video', { ref: film, src, poster: addressOf(still), muted: true, loop: true, playsInline: true, preload: 'auto', 'aria-hidden': true, style: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' } })}
      </Camera>
      <View style={styles.rim} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Camera's round corners (Camera.tsx).
  rim: { ...StyleSheet.absoluteFill, borderRadius: 30, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.18)', pointerEvents: 'none' },
});
