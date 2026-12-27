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
const WINDOW = { frame: 'window', ratio: 1600 / 1000 } as const;

export const CLIPS = {
  tiles: {
    ...PHONE,
    video: require('../../assets/showcase/tiles.mp4'),
    still: require('../../assets/showcase/tiles.jpg'),
    label: 'Drawers on Tiles opening to show their apps',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.7, x: 0.5, y: 0.36, zoom: 1.62 },
      { at: 3.3, x: 0.5, y: 0.42, zoom: 1.62 },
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
      { at: 0.3, x: 0.5, y: 0.37, zoom: 1.62 },
      { at: 2.5, x: 0.5, y: 0.33, zoom: 1.5 },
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
      { at: 2.9, x: 0.5, y: 0.76, zoom: 1.62 },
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
      { at: 5.6, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  desk: {
    video: require('../../assets/showcase/desk.mp4'),
    still: require('../../assets/showcase/desk.jpg'),
    ...WINDOW,
    label: 'LeafDesk on a computer: replying to a message, ticking off a task and looking at photos',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.9, x: 0.148, y: 0.6, zoom: 2.3 },
      { at: 4.2, x: 0.36, y: 0.42, zoom: 2.3 },
      { at: 6.3, x: 0.5, y: 0.2, zoom: 1.5 },
      { at: 7.5, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  deskApps: {
    ...WINDOW,
    video: require('../../assets/showcase/deskApps.mp4'),
    still: require('../../assets/showcase/deskApps.jpg'),
    label: 'Three of the phone’s apps open on a computer, each in a window of its own',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.9, x: 0.84, y: 0.5, zoom: 2.3 },
      { at: 2.6, x: 0.5, y: 0.5, zoom: 1 },
      { at: 8.1, x: 0.142, y: 0.55, zoom: 2.3 },
      { at: 10, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  // For LeafDesk's settings.
  deskCards: {
    ...WINDOW,
    video: require('../../assets/showcase/deskCards.mp4'),
    still: require('../../assets/showcase/deskCards.jpg'),
    label: 'Ticking off a list on a computer, and adding to it',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.6, x: 0.5, y: 0.4, zoom: 1.85 },
      { at: 4.7, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  deskMessages: {
    ...WINDOW,
    video: require('../../assets/showcase/deskMessages.mp4'),
    still: require('../../assets/showcase/deskMessages.jpg'),
    label: 'Replying to a message from a computer',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.5, x: 0.148, y: 0.6, zoom: 2.2 },
      { at: 3.9, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  deskPhotos: {
    ...WINDOW,
    video: require('../../assets/showcase/deskPhotos.mp4'),
    still: require('../../assets/showcase/deskPhotos.jpg'),
    label: 'Opening one of the phone’s photos on a computer, and copying it',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 1.6, x: 0.45, y: 0.3, zoom: 1.5 },
      { at: 3.1, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  deskPhone: {
    ...WINDOW,
    video: require('../../assets/showcase/deskPhone.mp4'),
    still: require('../../assets/showcase/deskPhone.jpg'),
    label: 'The phone’s screen in a window on a computer',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 2, x: 0.79, y: 0.44, zoom: 1.6 },
      { at: 7.1, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  deskDirect: {
    ...WINDOW,
    video: require('../../assets/showcase/deskDirect.mp4'),
    still: require('../../assets/showcase/deskDirect.jpg'),
    label: 'WiFi Direct opening for photos, and closing again',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 1.1, x: 0.5, y: 0.8, zoom: 1.7 },
      { at: 3.4, x: 0.5, y: 0.4, zoom: 1.25 },
      { at: 5.4, x: 0.5, y: 0.9, zoom: 1.7 },
      { at: 7.2, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  deskFiles: {
    ...WINDOW,
    video: require('../../assets/showcase/deskFiles.mp4'),
    still: require('../../assets/showcase/deskFiles.jpg'),
    label: 'Looking through the phone’s folders on a computer, and copying a file',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 1.4, x: 0.2, y: 0.15, zoom: 1.6 },
      { at: 3.0, x: 0.35, y: 0.2, zoom: 1.6 },
      { at: 4.1, x: 0.75, y: 0.9, zoom: 1.6 },
      { at: 6, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  deskScreenshot: {
    ...WINDOW,
    video: require('../../assets/showcase/deskScreenshot.mp4'),
    still: require('../../assets/showcase/deskScreenshot.jpg'),
    label: 'A new screenshot offered in At a Glance on a computer, and copied',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.7, x: 0.14, y: 0.25, zoom: 2.1 },
      { at: 4.8, x: 0.7, y: 0.9, zoom: 1.5 },
      { at: 6.1, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
} as const satisfies Record<string, ClipSource>;

export type ClipId = keyof typeof CLIPS;
/** Those of LeafDesk, which its settings play where the other pages have their small phone. */
export type DeskClip = Extract<ClipId, `desk${string}`>;
export const isDeskClip = (id: string): id is DeskClip => id.startsWith('desk') && id in CLIPS;
