import { Fragment, useContext, useEffect, useId } from 'react';
import { RootTagContext, StyleSheet, View, type RootTag } from 'react-native';
import { create } from 'zustand';

interface PortalState {
  /** In mount order, so later portals draw on top. */
  entries: { id: string; root: RootTag; node: React.ReactNode }[];
}

const usePortalStore = create<PortalState>(() => ({ entries: [] }));

/**
 * Renders its children at the app root (in PortalHost) instead of in place - 
 * above the pager and the bottom bar, but still inside Canopy's own window.
 * Sheets and full-screen widgets use this instead of RN `Modal`, whose separate
 * Android window gets no keyboard insets and can't see Canopy's blur target.
 */
export function Portal({ children }: { children: React.ReactNode }) {
  const id = useId();
  // The "Save to Leaf" window is a second React root sharing this store: each host draws only its own window's portals.
  const root = useContext(RootTagContext);

  useEffect(() => {
    usePortalStore.setState((state) => {
      const index = state.entries.findIndex((entry) => entry.id === id);
      if (index === -1) return { entries: [...state.entries, { id, root, node: children }] };
      const entries = [...state.entries];
      entries[index] = { id, root, node: children };
      return { entries };
    });
  }, [id, root, children]);

  useEffect(
    () => () => usePortalStore.setState((state) => ({ entries: state.entries.filter((entry) => entry.id !== id) })),
    [id],
  );

  return null;
}

/** Where portals draw. Mounted once per window, last, in its root layout. */
export function PortalHost() {
  const root = useContext(RootTagContext);
  const all = usePortalStore((state) => state.entries);
  const entries = all.filter((entry) => entry.root === root);
  if (entries.length === 0) return null;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {entries.map((entry) => (
        <Fragment key={entry.id}>{entry.node}</Fragment>
      ))}
    </View>
  );
}
