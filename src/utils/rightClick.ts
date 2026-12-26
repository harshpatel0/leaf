import { Platform } from 'react-native';

type Click = Pick<Event, 'preventDefault' | 'stopPropagation'>;

/** For LeafDesk, where a menu you'd hold something for on the phone comes up on a right click as well. Props for a View or a Pressable. */
export const rightClick = (open: (() => void) | undefined): object =>
  Platform.OS === 'web' && open
    ? {
        onContextMenu: (event: Click) => {
          event.preventDefault();
          // Not the card's own menu too.
          event.stopPropagation();
          open();
        },
      }
    : {};
