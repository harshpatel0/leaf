import { useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { elementOf } from '../ui/parts/mouse';

/** Leaf's frosted glass. The phone blurs a copy of the picture; a computer can blur what's really behind, by as much for its size. */
export function FrostView({ source, style, ...props }: ViewProps & { source: string | null }) {
  const ref = useRef<View>(null);
  useEffect(() => (source ? drawnOnceThere(elementOf(ref)) : undefined), [source]);
  return <View ref={ref} {...props} style={[style, source ? (blur as object) : null]} />;
}

/** For this long it's looked at, which is longer than anything takes to fade in. */
const FRAMES = 180;

/**
 * Glass that arrives on something fading in (At a Glance) is drawn with nothing to blur, and Chromium leaves it so until something
 * about it changes. So once it has faded in, it's blurred by a hair more.
 */
function drawnOnceThere(glass: HTMLElement | null): (() => void) | undefined {
  if (!glass) return;
  let left = FRAMES;
  let faded = false;
  let frame = requestAnimationFrame(function look() {
    let there = true;
    for (let at = glass.parentElement; at && there; at = at.parentElement) there = getComputedStyle(at).opacity === '1';
    if (!there) faded = true;
    else if (faded) return void (glass.style.backdropFilter = 'blur(20.1px)');
    if (--left > 0) frame = requestAnimationFrame(look);
  });
  return () => cancelAnimationFrame(frame);
}

const { blur } = StyleSheet.create({ blur: { backdropFilter: 'blur(20px)' } as object });
