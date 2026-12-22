import { Fragment } from 'react';

import { useUiStore } from '@/data/uiStore';

/**
 * Remounts what's inside when the interface style changes. Styles made with `createStyles` are read while
 * rendering, so everything that uses them has to render afresh. Wraps each route and the layers over them,
 * never the navigator itself (it would lose its place).
 */
export function InterfaceBoundary({ children }: { children: React.ReactNode }) {
  const interfaceId = useUiStore((state) => state.interfaceId);
  return <Fragment key={interfaceId}>{children}</Fragment>;
}
