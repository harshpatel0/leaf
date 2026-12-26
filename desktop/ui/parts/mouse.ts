import { useEffect, type RefObject } from 'react';
import type { View } from 'react-native';

export type Mouse = Pick<Event, 'preventDefault' | 'stopPropagation'> & { nativeEvent: MouseEvent };

interface Handlers {
  onClick?: (event: Mouse) => void;
  /** A right click. */
  onContextMenu?: (event: Mouse) => void;
  onPointerDown?: (event: Mouse) => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
}

/** What a mouse does, for a View: react-native-web passes these on, but React Native's types don't know them. Not for a Pressable, which keeps clicks for itself (`pressed`). */
export const mouse = (handlers: Handlers): object => handlers;

/** A Pressable's press, knowing where the mouse was. In a browser that event is the click itself. */
export const pressed = (press: (event: Mouse) => void) => (event: unknown) => press(event as Mouse);

export const elementOf = (ref: RefObject<View | null>): HTMLElement | null => ref.current as unknown as HTMLElement | null;

/** Marks a question over the window: until it's answered, `useKeys` hears nothing. */
export const asks = { dataSet: { asks: '' } } as object;

/** Keys, while this is on screen and nobody is typing. Return true when it was one of yours. */
export function useKeys(press: (event: KeyboardEvent) => boolean, on = true): void {
  useEffect(() => {
    if (!on) return;
    const heard = (event: KeyboardEvent) => {
      const { target } = event;
      if (document.querySelector('[data-asks]')) return;
      if (event.defaultPrevented || (target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (press(event)) event.preventDefault();
    };
    window.addEventListener('keydown', heard);
    return () => window.removeEventListener('keydown', heard);
  });
}

/** Ctrl+C, or Cmd+C, with no words selected that it would be for. */
export const isCopy = ({ key, ctrlKey, metaKey, altKey, shiftKey }: KeyboardEvent): boolean =>
  (ctrlKey || metaKey) && !altKey && !shiftKey && key.toLowerCase() === 'c' && !window.getSelection()?.toString();

/** Words shown while the mouse rests on a View. react-native-web has no `title`, so it's put on the element itself. */
export const hint = (words: string): object => ({
  ref: (view: View | null) => (view as unknown as HTMLElement | null)?.setAttribute('title', words),
});
