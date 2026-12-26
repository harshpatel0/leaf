import type { Shot } from '@/showcase/Camera';

/**
 * The recordings in LeafDesk's tour. Made with tools/demo-phone/leafdesk.js. Each ends on the picture it starts with, so it
 * loops. `at` is when the camera sets off, a little before what it's going to see.
 */
export interface FilmSource {
  video: unknown;
  still: unknown;
  /** For a screen reader. */
  label: string;
  shots: (Shot & { at: number })[];
}

/** Width over height, of all of them. */
export const FILM_RATIO = 1440 / 900;

export const FILMS = {
  cards: {
    video: require('./clips/cards.mp4'),
    still: require('./clips/cards.jpg'),
    label: 'Ticking off a list on Home, and adding to it',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.6, x: 0.5, y: 0.4, zoom: 1.85 },
      { at: 4.7, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  messages: {
    video: require('./clips/messages.mp4'),
    still: require('./clips/messages.jpg'),
    label: 'Replying to a message among the notifications',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.5, x: 0.148, y: 0.6, zoom: 2.2 },
      { at: 3.9, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  photos: {
    video: require('./clips/photos.mp4'),
    still: require('./clips/photos.jpg'),
    label: 'Opening a photo from the phone, and copying it',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 1.6, x: 0.45, y: 0.3, zoom: 1.5 },
      { at: 3.1, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  phone: {
    video: require('./clips/phone.mp4'),
    still: require('./clips/phone.jpg'),
    label: 'Opening Phone view, and using the phone in its window',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 2, x: 0.79, y: 0.44, zoom: 1.6 },
      { at: 7.1, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  apps: {
    video: require('./clips/apps.mp4'),
    still: require('./clips/apps.jpg'),
    label: 'Opening Messages, Photos and Spotify from the phone, each in a window of its own, and using them side by side',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.9, x: 0.82, y: 0.6, zoom: 1.7 },
      { at: 2.6, x: 0.5, y: 0.5, zoom: 1 },
      { at: 8.1, x: 0.142, y: 0.66, zoom: 1.8 },
      { at: 10, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
  assistant: {
    video: require('./clips/assistant.mp4'),
    still: require('./clips/assistant.jpg'),
    label: 'Asking Leaf Assistant about the weather, and to add milk to a list',
    shots: [
      { at: 0, x: 0.5, y: 0.5, zoom: 1 },
      { at: 0.4, x: 0.5, y: 0.2, zoom: 1.85 },
      { at: 6.7, x: 0.5, y: 0.5, zoom: 1 },
    ],
  },
} satisfies Record<string, FilmSource>;

export type FilmId = keyof typeof FILMS;
