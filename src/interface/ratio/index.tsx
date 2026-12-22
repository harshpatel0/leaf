import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';

import { Pager } from '@/components/Pager';
import { DrawerPage } from '@/components/pages/DrawerPage';
import { RootPage } from '@/components/pages/RootPage';
import { TilesPage } from '@/components/pages/TilesPage';
import { PageId } from '@/consts/pages';
import type { InterfaceParts } from '@/interface/types';

/** Root / Tiles / Drawer aren't separate screens: one strip, so drag-and-drop can cross from the Drawer to Tiles mid-gesture. */
function RatioHome() {
  return (
    <Pager
      pages={{
        [PageId.Root]: <RootPage />,
        [PageId.Tiles]: <TilesPage />,
        [PageId.Drawer]: <DrawerPage />,
      }}
    />
  );
}

/** The picture, still, filling the screen. */
export function StillBackdrop({ uri }: { uri: string }) {
  return <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={0} />;
}

export const ratioParts: InterfaceParts = {
  Home: RatioHome,
  Backdrop: StillBackdrop,
};
