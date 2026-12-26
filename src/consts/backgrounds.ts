import type { ImageSourcePropType } from 'react-native';

/**
 * Built-in backgrounds. Most are from Unsplash (free to use under the
 * Unsplash License; attribution shown wherever they're offered), fetched from
 * Unsplash's CDN: small previews for the picker, and a phone-sized crop
 * downloaded once when chosen. "My Collection" are Harsh's own photos,
 * bundled with the app (metadata stripped).
 */

export type BackgroundTone = 'dark' | 'light' | 'color' | 'mine';

interface BaseBackground {
  id: string;
  tone: BackgroundTone;
  title: string;
  photographer: string;
}

export type PresetBackground =
  | (BaseBackground & {
      source: 'unsplash';
      /** images.unsplash.com path id. */
      imageId: string;
    })
  | (BaseBackground & {
      source: 'bundled';
      image: ImageSourcePropType & number;
      /** Where and when it was taken, e.g. "Mombasa, Kenya, December 2024". */
      caption: string;
    });

const unsplash = (id: string, tone: BackgroundTone, title: string, photographer: string, imageId: string): PresetBackground => ({
  id,
  tone,
  title,
  photographer,
  source: 'unsplash',
  imageId,
});

export const PRESET_BACKGROUNDS: PresetBackground[] = [
  // My Collection - taken by Harsh.
  {
    id: 'mine-mombasa-tower',
    tone: 'mine',
    source: 'bundled',
    title: 'Tower at blue hour',
    photographer: 'Harsh Patel',
    caption: 'Mombasa, Kenya, December 2024',
    image: require('../../assets/backgrounds/mombasa.jpg'),
  },
  {
    id: 'mine-diani-shallows',
    tone: 'mine',
    source: 'bundled',
    title: 'Turquoise shallows',
    photographer: 'Harsh Patel',
    caption: 'Diani Beach, Kenya, August 2025',
    image: require('../../assets/backgrounds/diani.jpg'),
  },
  {
    id: 'mine-diani-afternoon',
    tone: 'mine',
    source: 'bundled',
    title: 'Afternoon tide',
    photographer: 'Harsh Patel',
    caption: 'Diani Beach, Kenya, August 2025',
    image: require('../../assets/backgrounds/diani-afternoon.jpg'),
  },
  {
    // No location in this one; the Diani video was shot three hours later the same day.
    id: 'mine-diani-sunrise',
    tone: 'mine',
    source: 'bundled',
    title: 'First light',
    photographer: 'Harsh Patel',
    caption: 'Diani Beach, Kenya, August 2025',
    image: require('../../assets/backgrounds/diani-sunrise.jpg'),
  },
  // Colour
  unsplash('MDnKs4wZNKw', 'color', 'A road with a mountain in the background', 'Taylor Keeran', 'photo-1691349810645-b2e04c1c82ee'),
  unsplash('oRADeT6em7E', 'color', 'Green trees and mountain under white clouds', 'Diego Sánchez', 'photo-1589215936585-83791f1201d8'),
  unsplash('nv5uZB7ReyY', 'color', 'Buildings under a clear blue sky', 'Domagoj Ćosić', 'photo-1548800687-96dc03940478'),
  unsplash('DQ_KYf1LF6E', 'color', 'Mountain silhouette under a starry night', 'Tyler Clemmensen', 'photo-1606247357835-d27fe83fc6a3'),
  unsplash('SRJkK4rtZvs', 'color', 'Stars above a mountain range', 'Jan Valečka', 'photo-1623228676065-7d44db19768b'),
  unsplash('C7ajRxH-VBk', 'color', 'A bridge over the water to the city', 'Adam Borkowski', 'photo-1644326138622-56ccf350c16c'),
  unsplash('LndMf4_xf28', 'color', 'Chapel Bridge, Lucerne', 'Karsten Winegeart', 'photo-1789700537085-f6127b35ae33'),
  // Dark & Light
  unsplash('rqWoB4LFgmc', 'dark', 'Aerial black sand beach with wave', 'Jeremy Bishop', 'photo-1501975558162-0be7b8ca95ea'),
  unsplash('xUpbQ9GX7SQ', 'dark', 'White clouds on black background', 'Ramiro Pianarosa', 'photo-1612988952181-c995680479a2'),
  unsplash('Y5-_VZnBRp0', 'dark', 'A black and white photo of a plant', 'Annie Spratt', 'photo-1653051611492-50e9f575ba45'),
  unsplash('T9atF7iWhxw', 'dark', 'A black and white photo of a column', 'Content Pixie', 'photo-1653315215217-ac5b8dde9cd3'),
  unsplash('heP25hbSsgk', 'dark', 'A black and white photo of two tall buildings', 'Mike Hindle', 'photo-1673265162125-2940f9a2d00a'),
  unsplash('ps8Cfl8os70', 'light', 'White concrete wall with hole', 'The Blowup', 'photo-1616488312210-d0298a0d1c25'),
  unsplash('2oV89gyN2DQ', 'light', 'Mountain photo', 'Fabrizio Conti', 'photo-1532432670089-364c6605070c'),
  unsplash('TrULZsI0V7Y', 'light', 'Grayscale photography of mountain', 'K K', 'photo-1559105283-9f6ec11e3bf1'),
  unsplash('ygfPn1lc11M', 'light', 'A building with balconies', 'Julia Kadel', 'photo-1660229871424-329197c246c3'),
];

/** What a new Leaf starts with, and what a small phone shows when the picture is your wallpaper, which Leaf can't read. Bundled, so it needs no network. */
export const FIRST_BACKGROUND = PRESET_BACKGROUNDS.find((preset) => preset.id === 'mine-diani-sunrise') ?? PRESET_BACKGROUNDS[0];

const CDN = 'https://images.unsplash.com';

/** Small portrait preview for the picker. */
export function presetPreview(preset: PresetBackground): ImageSourcePropType {
  if (preset.source === 'bundled') return preset.image;
  return { uri: `${CDN}/${preset.imageId}?auto=format&fit=crop&crop=entropy&w=300&h=560&q=70` };
}

/** Phone-sized portrait crop, downloaded when chosen (Unsplash only). */
export function presetFullUrl(preset: PresetBackground & { source: 'unsplash' }): string {
  return `${CDN}/${preset.imageId}?fm=jpg&fit=crop&crop=entropy&w=1200&h=2600&q=85`;
}

/** The whole photo, not cropped, for a computer's screen. */
export function presetWideUrl(preset: PresetBackground & { source: 'unsplash' }): string {
  return `${CDN}/${preset.imageId}?fm=jpg&fit=max&w=3840&h=3840&q=88`;
}

/** The photo's Unsplash page, with the referral tags Unsplash asks apps to use. */
export function presetPageUrl(preset: PresetBackground): string | null {
  if (preset.source !== 'unsplash') return null;
  return `https://unsplash.com/photos/${preset.id}?utm_source=leaf&utm_medium=referral`;
}

export const UNSPLASH_URL = 'https://unsplash.com/?utm_source=leaf&utm_medium=referral';
