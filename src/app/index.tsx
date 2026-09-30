import { Redirect } from 'expo-router';

import { HomeAppPrompt } from '@/components/HomeAppPrompt';
import { Pager } from '@/components/Pager';
import { DrawerPage } from '@/components/pages/DrawerPage';
import { RootPage } from '@/components/pages/RootPage';
import { TilesPage } from '@/components/pages/TilesPage';
import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';

/**
 * The only route. Root/Tiles/Drawer aren't separate navigable screens - they're
 * mounted together inside one swipeable strip (see Pager) so drag-and-drop can
 * cross the Drawer/Tiles boundary mid-gesture.
 */
export default function HomeScreen() {
  const onboarded = useUiStore((state) => state.onboarded);
  // First run: set things up before landing home.
  if (!onboarded) return <Redirect href="/onboarding" />;
  return (
    <>
      <Pager
        pages={{
          [PageId.Root]: <RootPage />,
          [PageId.Tiles]: <TilesPage />,
          [PageId.Drawer]: <DrawerPage />,
        }}
      />
      <HomeAppPrompt />
    </>
  );
}
