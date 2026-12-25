import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { elementOf } from './mouse';

/** At the end of a list: says when it's nearly on screen, so there can be more of it. */
export function Endless({ onNear }: { onNear: () => void }) {
  const end = useRef<View>(null);
  const near = useRef(onNear);
  useEffect(() => void (near.current = onNear));
  useEffect(() => {
    const element = elementOf(end);
    if (!element) return;
    const watch = new IntersectionObserver(([seen]) => seen.isIntersecting && near.current(), { rootMargin: '600px' });
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return <View ref={end} style={{ height: 1 }} />;
}
