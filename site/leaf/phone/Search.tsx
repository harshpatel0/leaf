import { useEffect } from 'react';
import { create } from 'zustand';

import { SearchOverlay } from '@/components/SearchOverlay';

import { newestField, type } from './hands';

/** Leaf's search, opened by the tour with something typed. (Tapping the bar opens Leaf's own.) */
export const useSearching = create<{ words: string | null }>(() => ({ words: null }));

export function TourSearch() {
  const words = useSearching((state) => state.words);
  useEffect(() => {
    if (!words) return;
    let typed = 0;
    const timer = setInterval(() => {
      const field = newestField();
      if (!field) return;
      type(field, words.slice(0, (typed += 1)));
      if (typed >= words.length) clearInterval(timer);
    }, 220);
    return () => clearInterval(timer);
  }, [words]);
  return <SearchOverlay visible={words !== null} onClose={() => useSearching.setState({ words: null })} />;
}
