import type { ImageSourcePropType } from 'react-native';
import type { VideoSource } from 'expo-video';

import type { Shot } from '@/showcase/Camera';

/**
 * The recordings in the tour. Made with tools/demo-phone (see its README). A clip starts and ends on the same picture, so
 * it loops, and its last shot is the whole of it. `at` is when the camera sets off, a little before what it's going to see.
 */
export interface ClipSource {
  video: VideoSource;
  still: ImageSourcePropType;
  frame: 'phone' | 'window';
  /** Width over height. */
  ratio: number;
  /** For a screen reader. */
  label: string;
  shots: (Shot & { at: number })[];
}

const PHONE = { frame: 'phone', ratio: 1080 / 2400 } as const;

export const CLIPS = {
  tiles: {
    ...PHONE,
    video: require('../../assets/showcase/tiles.mp4'),
    still: require('../../assets/showcase/tiles.jpg'),
    label: 'Drawers on Tiles opening to show their apps',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.7, x: 0.5, y: 0.34, zoom: 1.62 },
      { at: 3.3, x: 0.5, y: 0.45, zoom: 1.62 },
      { at: 5.6, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  root: {
    ...PHONE,
    video: require('../../assets/showcase/root.mp4'),
    still: require('../../assets/showcase/root.jpg'),
    label: 'Ticking off a shopping list on Root, then scrolling to screen time and the weather',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.3, x: 0.5, y: 0.27, zoom: 1.62 },
      { at: 2.7, x: 0.5, y: 0.24, zoom: 1.5 },
      { at: 5.6, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  glance: {
    ...PHONE,
    video: require('../../assets/showcase/glance.mp4'),
    still: require('../../assets/showcase/glance.jpg'),
    label: 'Swiping to a message in At a Glance and replying to it',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.4, x: 0.5, y: 0.83, zoom: 1.7 },
      { at: 3.2, x: 0.5, y: 0.72, zoom: 1.62 },
      { at: 6.5, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  pause: {
    ...PHONE,
    video: require('../../assets/showcase/pause.mp4'),
    still: require('../../assets/showcase/pause.jpg'),
    label: 'Opening Instagram, and Leaf asking you to take a breath first',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.5, x: 0.5, y: 0.44, zoom: 1.62 },
      { at: 3.6, x: 0.5, y: 0.86, zoom: 1.62 },
      { at: 5.3, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  desk: {
    video: require('../../assets/showcase/desk.mp4'),
    still: require('../../assets/showcase/desk.jpg'),
    frame: 'window',
    ratio: 1600 / 1000,
    label: 'LeafDesk on a computer: replying to a message, ticking off a task and looking at photos',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.9, x: 0.148, y: 0.6, zoom: 2.3 },
      { at: 4.2, x: 0.36, y: 0.42, zoom: 2.3 },
      { at: 6.3, x: 0.5, y: 0.2, zoom: 1.5 },
      { at: 7.5, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
} as const satisfies Record<string, ClipSource>;

export type ClipId = keyof typeof CLIPS;
