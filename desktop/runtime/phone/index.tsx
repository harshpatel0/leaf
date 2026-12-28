/** The phone in Leaf Runtime: the website's (site/leaf), with your cards on it, answered by the window around it. */
import '../../../site/leaf/made/web';
import '../../ui/styles';
import '../../../site/leaf/phone/browser';

import { registerRootComponent } from 'expo';
import { useEffect } from 'react';

import { isLightTheme } from '@/consts/colors';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useUiStore } from '@/data/uiStore';

import { Leaf, Shell } from '../../../site/leaf/Leaf';
import { drawFor } from '../../../site/leaf/made/apps';
import { switchOn } from '../../../site/leaf/made/cards';
import { BOTTOM, Screens, TOP } from '../../../site/leaf/phone/Screens';

import { phone, tellPhrases, useStage } from './control';
import { host } from './host';
import { Stage } from './Stage';

for (const name of ['400Regular', '500Medium', '600SemiBold', '700Bold', '800ExtraBold']) {
  const font = new FontFace(`Jost_${name}`, `url(${new URL(`../fonts/jost-${name.slice(0, 3)}.ttf`, location.href).href})`);
  document.fonts.add(font);
  void font.load();
}
const INSETS = { top: TOP, bottom: BOTTOM, left: 0, right: 0 };
/** A card by itself has no status bar or gesture pill to keep clear of. */
const BARE = { top: 0, bottom: 0, left: 0, right: 0 };

switchOn('');
// The website's phone leaves cards from outside off.
useUiStore.setState({ hidePinnedTiles: false });
void useInstalledAppsStore.getState().refresh();
useUiStore.subscribe(({ theme, accentTone }) => void (drawFor(isLightTheme(theme, accentTone)) && useInstalledAppsStore.getState().refresh()));

function Runtime() {
  const { mode, wall } = useStage();
  useEffect(() => {
    tellPhrases();
    host().ready(phone);
  }, []);
  return mode === 'leaf' ? (
    <Leaf wall={wall} insets={INSETS} frame />
  ) : (
    <Shell wall={wall} insets={BARE} over={<Screens frame={false} />}>
      <Stage />
    </Shell>
  );
}

registerRootComponent(Runtime);
