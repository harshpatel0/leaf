import { createElement } from 'react';

import { iconNamed } from '@/external/icons';

/** One of the icons a card can ask for by name; an unknown name gets the default. */
export function NamedIcon({ name, size, color }: { name: string | null; size: number; color: string }) {
  return createElement(iconNamed(name), { size, color });
}
