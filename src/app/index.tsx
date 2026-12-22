import { Redirect } from 'expo-router';

import { HomeAppPrompt } from '@/components/HomeAppPrompt';
import { useUiStore } from '@/data/uiStore';
import { useLook } from '@/interface/current';
import { InterfaceBoundary } from '@/interface/InterfaceBoundary';
import { INTERFACES } from '@/interface/registry';

/**
 * The only route. What it shows is the active interface style's home - Root, Tiles and Drawer,
 * mounted together inside one swipeable strip (see Pager).
 */
export default function HomeScreen() {
  const onboarded = useUiStore((state) => state.onboarded);
  const { Home } = INTERFACES[useLook().id];
  // First run: set things up before landing home.
  if (!onboarded) return <Redirect href="/onboarding" />;
  return (
    <InterfaceBoundary>
      <Home />
      <HomeAppPrompt />
    </InterfaceBoundary>
  );
}
