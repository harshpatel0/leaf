/**
 * Built-in backgrounds, all from Unsplash (free to use under the Unsplash
 * License; attribution shown wherever they're offered). Images are fetched
 * from Unsplash's CDN: small previews for the picker, and a phone-sized crop
 * downloaded once when chosen.
 */

export type BackgroundTone = 'dark' | 'light';

export interface PresetBackground {
  id: string;
  tone: BackgroundTone;
  title: string;
  photographer: string;
  /** images.unsplash.com path id. */
  imageId: string;
}

export const PRESET_BACKGROUNDS: PresetBackground[] = [
  { id: 'rqWoB4LFgmc', tone: 'dark', title: 'Aerial black sand beach with wave', photographer: 'Jeremy Bishop', imageId: 'photo-1501975558162-0be7b8ca95ea' },
  { id: 'xUpbQ9GX7SQ', tone: 'dark', title: 'White clouds on black background', photographer: 'Ramiro Pianarosa', imageId: 'photo-1612988952181-c995680479a2' },
  { id: 'Y5-_VZnBRp0', tone: 'dark', title: 'A black and white photo of a plant', photographer: 'Annie Spratt', imageId: 'photo-1653051611492-50e9f575ba45' },
  { id: 'T9atF7iWhxw', tone: 'dark', title: 'A black and white photo of a column', photographer: 'Content Pixie', imageId: 'photo-1653315215217-ac5b8dde9cd3' },
  { id: 'heP25hbSsgk', tone: 'dark', title: 'A black and white photo of two tall buildings', photographer: 'Mike Hindle', imageId: 'photo-1673265162125-2940f9a2d00a' },
  { id: 'ps8Cfl8os70', tone: 'light', title: 'White concrete wall with hole', photographer: 'The Blowup', imageId: 'photo-1616488312210-d0298a0d1c25' },
  { id: '2oV89gyN2DQ', tone: 'light', title: 'Mountain photo', photographer: 'Fabrizio Conti', imageId: 'photo-1532432670089-364c6605070c' },
  { id: 'TrULZsI0V7Y', tone: 'light', title: 'Grayscale photography of mountain', photographer: 'K K', imageId: 'photo-1559105283-9f6ec11e3bf1' },
  { id: 'ygfPn1lc11M', tone: 'light', title: 'A building with balconies', photographer: 'Julia Kadel', imageId: 'photo-1660229871424-329197c246c3' },
];

const CDN = 'https://images.unsplash.com';

/** Small portrait preview for the picker. */
export function presetPreviewUrl(preset: PresetBackground): string {
  return `${CDN}/${preset.imageId}?auto=format&fit=crop&crop=entropy&w=300&h=560&q=70`;
}

/** Phone-sized portrait crop, downloaded when chosen. */
export function presetFullUrl(preset: PresetBackground): string {
  return `${CDN}/${preset.imageId}?fm=jpg&fit=crop&crop=entropy&w=1200&h=2600&q=85`;
}

/** The photo's Unsplash page, with the referral tags Unsplash asks apps to use. */
export function presetPageUrl(preset: PresetBackground): string {
  return `https://unsplash.com/photos/${preset.id}?utm_source=canopy&utm_medium=referral`;
}

export const UNSPLASH_URL = 'https://unsplash.com/?utm_source=canopy&utm_medium=referral';
