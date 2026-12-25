import { host } from './host';
import { useLink } from './link';

/** Where the window can show a picture from that Leaf's code would load by itself. */
export function pictureAt(uri: string | undefined): string | undefined {
  if (!uri) return undefined;
  if (/^https?:/i.test(uri)) return new URL(uri).origin === window.location.origin ? uri : host.address('web', { url: uri });
  if (!uri.startsWith('file:')) return uri;
  const { phone } = useLink.getState();
  return phone ? host.address('phone', { phone, uri }) : undefined;
}
