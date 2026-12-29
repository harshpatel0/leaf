import { host } from './host';
import { fast, useLink } from './link';

/** Where the window can show a picture from that Leaf's code would load by itself. */
export function pictureAt(uri: string | undefined): string | undefined {
  if (!uri) return undefined;
  // Already one of LeafDesk's own (scheme.rs). Windows has those as http, and they'd be looked for on the internet.
  if (/^(leaf:|https?:\/\/leaf\.localhost\/)/i.test(uri)) return uri;
  if (/^https?:/i.test(uri)) return new URL(uri).origin === window.location.origin ? uri : host.address('web', { url: uri });
  if (!uri.startsWith('file:')) return uri;
  const { phone } = useLink.getState();
  return phone ? host.address('phone', { phone, uri }) : undefined;
}

/** The same for an app's icon, which stays on this computer once it has been here. Over Bluetooth it's only ever that one, or none. */
export function iconAt(uri: string | undefined): string | undefined {
  const { phone } = useLink.getState();
  return uri?.startsWith('file:') && phone ? host.address('phone', { phone, uri, icon: fast() ? 'full' : 'kept' }) : pictureAt(uri);
}
