import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { StyleSheet, View } from 'react-native';

/**
 * Leaf's Portal, for one browser window. The phone's keeps its windows apart with RootTagContext, which
 * react-native-web doesn't have; here React's own portal does the job.
 */
export function Portal({ children }: { children: ReactNode }) {
  const host = document.getElementById(HOST);
  return host ? createPortal(<View pointerEvents="box-none" style={StyleSheet.absoluteFill}>{children}</View>, host) : null;
}

const HOST = 'leafdesk-overlays';

/** Mounted once, last, in App. */
export function PortalHost() {
  return <View nativeID={HOST} pointerEvents="box-none" style={StyleSheet.absoluteFill} />;
}
