import { useState } from 'react';
import { ScrollView, type LayoutChangeEvent, type ScrollViewProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { usePagerGesture } from '@/context/PagerGestureContext';
import { useCardGesture } from '@/root/CardGestureContext';

/**
 * A horizontal row of chips inside a page or card. When the chips overflow,
 * a sideways swipe on them scrolls the row - it wins over the card's actions
 * swipe and the pager. When they all fit, the row doesn't scroll at all, so
 * the same swipe falls through to paging.
 */
export function ChipScroll({ children, onLayout, onContentSizeChange, ...props }: Omit<ScrollViewProps, 'horizontal'>) {
  const pager = usePagerGesture();
  const card = useCardGesture();
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const overflowing = viewport > 0 && content > viewport + 1;

  const blocked = [pager, card].filter((g) => g !== null);
  let native = Gesture.Native().enabled(overflowing).disallowInterruption(true);
  if (blocked.length > 0) native = native.blocksExternalGesture(...blocked);

  return (
    <GestureDetector gesture={native}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        {...props}
        scrollEnabled={overflowing}
        onLayout={(e: LayoutChangeEvent) => {
          setViewport(e.nativeEvent.layout.width);
          onLayout?.(e);
        }}
        onContentSizeChange={(w, h) => {
          setContent(w);
          onContentSizeChange?.(w, h);
        }}
      >
        {children}
      </ScrollView>
    </GestureDetector>
  );
}
