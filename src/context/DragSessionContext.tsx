import { createContext, useContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';

/** A single in-flight drag: what's being dragged, and where it's hovering. */
export interface DragSession {
  kind: 'app' | 'folder';
  packageName?: string;
  folderId?: string;
}

export interface DragSessionContextValue {
  activeDrag: SharedValue<DragSession | null>;
  hoveredDropTargetId: SharedValue<string | null>;
}

export const DragSessionContext = createContext<DragSessionContextValue | null>(null);

export function useDragSession(): DragSessionContextValue {
  const ctx = useContext(DragSessionContext);
  if (!ctx) throw new Error('useDragSession must be used within a DragSessionContext.Provider');
  return ctx;
}
