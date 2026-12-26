import { PixelRatio, Dimensions } from 'react-native';

/**
 * Unsplash API (api.unsplash.com), for searching wallpapers from Settings →
 * Background. Follows Unsplash's API guidelines: pictures are shown straight
 * from their CDN, choosing one pings its download endpoint, and every photo is
 * credited to its photographer and Unsplash, linked with the referral tags.
 */

const API = 'https://api.unsplash.com';
const REFERRAL = 'utm_source=leaf&utm_medium=referral';

/** A key built into the app, if one was set at build time. */
export const BUILT_IN_UNSPLASH_KEY = process.env.EXPO_PUBLIC_UNSPLASH_ACCESS_KEY?.trim() || null;

export interface UnsplashPhoto {
  id: string;
  description: string | null;
  /** Average colour, shown while the picture loads. */
  color: string | null;
  blur_hash: string | null;
  width: number;
  height: number;
  urls: { raw: string; small: string; regular: string };
  links: { html: string; download_location: string };
  user: { name: string; username: string; links: { html: string } };
}

/** Who took it, saved with a chosen photo so it stays credited. */
export interface UnsplashCredit {
  id: string;
  photographer: string;
  photographerUrl: string;
  photoUrl: string;
  /** Where the picture is, for another size of it. Not in one chosen before this was kept. */
  raw?: string;
}

export interface UnsplashPage {
  photos: UnsplashPhoto[];
  /** Whether there's another page after this one. */
  more: boolean;
}

export class UnsplashError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const PER_PAGE = 30;

async function call<T>(path: string, key: string): Promise<{ body: T; headers: Headers }> {
  const response = await fetch(`${API}${path}`, {
    headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' },
  });
  if (!response.ok) {
    const message =
      response.status === 401
        ? 'Unsplash didn’t accept that key'
        : response.status === 403
          ? 'Unsplash’s hourly limit is used up - try again later'
          : `Unsplash couldn’t be reached (${response.status})`;
    throw new UnsplashError(message, response.status);
  }
  return { body: (await response.json()) as T, headers: response.headers };
}

/**
 * Portrait photos for `query`, or - with no query - Unsplash's own
 * Wallpapers topic. `page` starts at 1.
 */
export async function searchUnsplash(query: string, page: number, key: string): Promise<UnsplashPage> {
  const q = query.trim();
  if (!q) {
    const { body, headers } = await call<UnsplashPhoto[]>(
      `/topics/wallpapers/photos?orientation=portrait&per_page=${PER_PAGE}&page=${page}`,
      key,
    );
    const total = Number(headers.get('x-total') ?? 0);
    return { photos: body, more: page * PER_PAGE < total };
  }
  const { body } = await call<{ total_pages: number; results: UnsplashPhoto[] }>(
    `/search/photos?query=${encodeURIComponent(q)}&orientation=portrait&per_page=${PER_PAGE}&page=${page}`,
    key,
  );
  return { photos: body.results, more: page < body.total_pages };
}

/** Tells Unsplash the photo was downloaded - required whenever one is used. */
export function trackUnsplashDownload(photo: UnsplashPhoto, key: string): void {
  void fetch(photo.links.download_location, {
    headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' },
  }).catch(() => {});
}

/** A crop the size of this phone's screen, to download and use. */
export function unsplashScreenUrl(photo: UnsplashPhoto): string {
  const { width, height } = Dimensions.get('screen');
  const scale = PixelRatio.get();
  const w = Math.min(1600, Math.round(width * scale));
  const h = Math.min(3600, Math.round(height * scale));
  return `${photo.urls.raw}&fm=jpg&fit=crop&crop=entropy&w=${w}&h=${h}&q=85`;
}

/** The whole photo, not cropped and as large as a 4K screen, for LeafDesk. */
export const unsplashWideUrl = (raw: string): string => `${raw}&fm=jpg&fit=max&w=3840&h=3840&q=88`;

export async function unsplashRawUrl(id: string, key: string): Promise<string> {
  return (await call<UnsplashPhoto>(`/photos/${encodeURIComponent(id)}`, key)).body.urls.raw;
}

/** A small portrait thumbnail for the grid. */
export function unsplashThumbUrl(photo: UnsplashPhoto): string {
  return `${photo.urls.raw}&auto=format&fit=crop&crop=entropy&w=300&h=600&q=70`;
}

export function creditFor(photo: UnsplashPhoto): UnsplashCredit {
  return {
    id: photo.id,
    photographer: photo.user.name,
    photographerUrl: photo.user.links.html,
    photoUrl: photo.links.html,
    raw: photo.urls.raw,
  };
}

/** An Unsplash link with the referral tags Unsplash asks apps to use. */
export function withReferral(url: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}${REFERRAL}`;
}

export const UNSPLASH_DEVELOPERS_URL = 'https://unsplash.com/oauth/applications';
