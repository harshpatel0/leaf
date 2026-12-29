import { useEffect, useRef } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';

import { elementOf } from '../ui/parts/mouse';

/** Leaf's frosted glass, in the tray's Leaf as in LeafDesk's own window: what's really behind, blurred by as much for its size. */
export function FrostView({ source, style, ...props }: ViewProps & { source: string | null }) {
  const ref = useRef<View>(null);
  useEffect(() => {
    const glass = elementOf(ref);
    if (glass && source) return drawnOnceThere(glass);
  }, [source]);
  return <View ref={ref} {...props} style={[style, source ? (blur as object) : null]} />;
}

/** For this long it's looked at, which is longer than anything takes to fade in. */
const FRAMES = 180;

/**
 * Glass that arrives on something fading in is drawn with nothing to blur, and Chromium leaves it so until something about it
 * changes. So once it has faded in, it's blurred by a hair more.
 */
function drawnOnceThere(glass: HTMLElement): () => void {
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

// The -webkit- name too, for Macs before Safari 18.
const { blur } = StyleSheet.create({ blur: { backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' } as object });
