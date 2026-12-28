/**
 * Leaf on its website: the real thing, from src/, with made-up messages, cards and a few apps (made/) where a phone's would be.
 * Nothing in it asks anything of the internet (made/web.ts, which has to come first).
 */
import './made/web';
import '../../desktop/ui/styles';
import './phone/browser';

import { registerRootComponent } from 'expo';

import { isLightTheme } from '@/consts/colors';
import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useUiStore } from '@/data/uiStore';

import { Bento } from './Bento';
import { Leaf } from './Leaf';
import { drawFor } from './made/apps';
import { switchOn } from './made/cards';
import { setFor } from './made/film';
import { layOut } from './made/rest';
import { BOTTOM, TOP } from './phone/Screens';

// The website's own copies.
const wall = new URL('../media/wall.jpg', location.href).href;
for (const name of ['400Regular', '500Medium', '600SemiBold', '700Bold', '800ExtraBold']) {
  const font = new FontFace(`Jost_${name}`, `url(${new URL(`../fonts/jost-${name.slice(0, 3)}.ttf`, location.href).href})`);
  document.fonts.add(font);
  void font.load();
}
/** Filling a real phone's screen, which has its own clock. */
const whole = location.search === '?whole';
const INSETS = { top: whole ? 12 : TOP, bottom: whole ? 8 : BOTTOM, left: 0, right: 0 };

/** Every card, side by side, for the page to slide along. */
const cards = location.search === '?cards';

switchOn(wall);
if (cards) layOut();
/** Being filmed. */
const clip = new URLSearchParams(location.search).get('film');
if (clip) setFor(clip);
void useInstalledAppsStore.getState().refresh();
// The apps' icons are white lines, or dark ones on a light theme.
useUiStore.subscribe(({ theme, accentTone }) => void (drawFor(isLightTheme(theme, accentTone)) && useInstalledAppsStore.getState().refresh()));

const Site = () => <Leaf wall={wall} insets={INSETS} frame={!whole} />;

registerRootComponent(cards ? Bento : Site);
