import { carryPicture } from './carry';

/** How each kind of picture starts, in base64. Anything else isn't shown, whatever it says it is. */
const KINDS: [start: string, type: string][] = [
  ['iVBORw0KGgo', 'png'],
  ['/9j/', 'jpeg'],
  ['R0lGOD', 'gif'],
  ['UklGR', 'webp'],
];

/** A picture from a card's source, as an address that holds the whole picture. Null when it can't be had. */
export async function download(server: string, src: string): Promise<string | null> {
  const picture = await carryPicture(server, src).catch(() => null);
  const kind = picture && KINDS.find(([start]) => picture.startsWith(start));
  return kind ? `data:image/${kind[1]};base64,${picture}` : null;
}
