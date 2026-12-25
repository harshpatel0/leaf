import { useContext, type ComponentProps } from 'react';

import { useColors } from '@/hooks/useColors';
import { OnCardContext, Surface } from '@/ui/Surface';

/** A card of LeafDesk's own, made as Leaf's are: what's on it is painted to suit, so in Glass the glass shows through. */
export function Plate({ children, radius = 26, ...props }: Omit<ComponentProps<typeof Surface>, 'material'>) {
  return (
    <Surface {...props} material="card" radius={radius}>
      <OnCardContext.Provider value>{children}</OnCardContext.Provider>
    </Surface>
  );
}

/** For what stands out from what it's on: a field, a line, the row under the mouse. As Leaf's `inset` surfaces choose theirs. */
export function useInset(): string {
  const colors = useColors();
  return useContext(OnCardContext) ? colors.tile : colors.surfaceElevated;
}
