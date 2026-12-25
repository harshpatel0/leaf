import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { elementOf } from './mouse';
import { arrive, copyOf, depart, EASE, from, MS, still, type Way } from './motion';

/** Comes in as it's mounted, and fades once it's gone. */
export function Moving({ way = 'fade', style, children }: { way?: Way; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const ref = useRef<View>(null);
  useLayoutEffect(() => {
    const element = elementOf(ref);
    if (!element) return;
    arrive(element, way);
    return () => leave(element);
  }, [way]);
  return <View ref={ref} style={style}>{children}</View>;
}

function leave(element: HTMLElement) {
  if (!still()) depart(copyOf(element), document.body, 'fixed', element.getBoundingClientRect(), { opacity: 0 });
}

/** What's behind goes dark while the box over it comes in. The box says it's the one with `box`. */
export function Over({ scrim, children, style }: { scrim: ReactNode; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const ref = useRef<View>(null);
  useLayoutEffect(() => {
    const element = elementOf(ref);
    if (!element) return;
    const inside = element.querySelector('[data-box]');
    if (element.firstElementChild) from(element.firstElementChild, { opacity: 0 });
    if (inside) arrive(inside, 'pop');
    return () => leave(element);
  }, []);
  return (
    <View ref={ref} style={[StyleSheet.absoluteFill, style]}>
      <View style={StyleSheet.absoluteFill}>{scrim}</View>
      {children}
    </View>
  );
}

/** `asks`: it's a question, too (mouse.ts). */
export const box = { dataSet: { box: '' } } as object;
export const askingBox = { dataSet: { box: '', asks: '' } } as object;

/** What has just gone from each place, until the next one is there to go the other way. A page can have a place of its own inside it. */
const gone = new WeakMap<HTMLElement, { copy: HTMLElement; at: number | null }>();

interface SlideProps {
  /** What's shown: a new one takes the place of the last. */
  id: string;
  /** Its place in the row, as on the phone: what's further along comes from the right. Null for what isn't in one. */
  at: number | null;
  /** Only a little way, for something inside a page. */
  short?: boolean;
  children: ReactNode;
}

export function Slide({ id, ...rest }: SlideProps) {
  return <View style={styles.clip}><Sliding key={id} {...rest} /></View>;
}

function Sliding({ at, short = false, children }: Omit<SlideProps, 'id'>) {
  const ref = useRef<View>(null);
  useLayoutEffect(() => {
    const element = elementOf(ref);
    const into = element?.parentElement;
    if (!element || !into) return;
    // The first one of all just is there.
    const last = gone.get(into);
    gone.delete(into);
    if (last) {
      const all = { left: 0, top: 0, width: into.clientWidth, height: into.clientHeight };
      const way = last.at !== null && at !== null ? Math.sign(at - last.at) : 0;
      if (way === 0) {
        depart(last.copy, into, 'absolute', all, { opacity: 0 });
        arrive(element, 'rise');
      } else if (short) {
        depart(last.copy, into, 'absolute', all, { opacity: 0, transform: `translateX(${way * -28}px)` });
        from(element, { opacity: 0, transform: `translateX(${way * 28}px)` });
      } else {
        // Never see-through, so Glass keeps its blur.
        depart(last.copy, into, 'absolute', all, { transform: `translateX(${way * -100}%)` }, MS.page);
        from(element, { transform: `translateX(${way * 100}%)` }, MS.page);
      }
    }
    return () => {
      if (still()) return;
      const mine = { copy: copyOf(element), at };
      gone.set(into, mine);
      // All of it went, and nothing's coming.
      setTimeout(() => {
        if (gone.get(into) === mine) gone.delete(into);
      });
    };
  }, [at, short]);
  return <View ref={ref} style={styles.fill}>{children}</View>;
}

/** Less than this isn't worth moving. */
const LEAST = 3;

/** Things in a column: a new one comes in, one that's gone fades, and the rest glide to where they are now. */
export function Glide({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const ref = useRef<View>(null);
  useEffect(() => {
    const column = elementOf(ref);
    return column ? glide(column) : undefined;
  }, []);
  return <View ref={ref} style={style}>{children}</View>;
}

function glide(column: HTMLElement): () => void {
  const leaving = new WeakSet<Node>();
  const moves = new WeakMap<Element, Animation>();
  let places = new Map<HTMLElement, { left: number; top: number; width: number; height: number }>();
  let width = column.clientWidth;
  const look = () => {
    const now: typeof places = new Map();
    for (const one of column.children) {
      if (one instanceof HTMLElement && !leaving.has(one)) now.set(one, { left: one.offsetLeft, top: one.offsetTop, width: one.offsetWidth, height: one.offsetHeight });
    }
    return now;
  };
  const sizes = new ResizeObserver(() => settle());
  const settle = () => {
    const before = places;
    places = look();
    // The window's being resized: everything moves by itself.
    const same = column.clientWidth === width;
    width = column.clientWidth;
    for (const one of before.keys()) if (!places.has(one)) sizes.unobserve(one);
    for (const one of places.keys()) if (!before.has(one)) sizes.observe(one);
    if (!same || still()) return;
    for (const [one, at] of before) {
      if (places.has(one) || at.height === 0) continue;
      const copy = copyOf(one);
      leaving.add(copy);
      depart(copy, column, 'absolute', at, { opacity: 0, transform: 'scale(0.97)' });
    }
    for (const [one, at] of places) {
      const was = before.get(one);
      if (!was) {
        arrive(one, 'rise');
        continue;
      }
      const moving = moves.get(one);
      const by = was.top - at.top;
      if (Math.abs(by) < LEAST) continue;
      // It may still be on its way from the last time.
      const left = moving?.playState === 'running' ? new DOMMatrix(getComputedStyle(one).transform).m42 : 0;
      moving?.cancel();
      moves.set(one, one.animate([{ transform: `translateY(${by + left}px)` }, { transform: 'none' }], { duration: MS.usual, easing: EASE }));
    }
  };
  places = look();
  for (const one of places.keys()) sizes.observe(one);
  const changes = new MutationObserver(settle);
  changes.observe(column, { childList: true });
  return () => {
    sizes.disconnect();
    changes.disconnect();
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  clip: { flex: 1, minHeight: 0, overflow: 'hidden' },
});
