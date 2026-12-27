/** Where a browser isn't a phone. */
import { Alert, AppState, Linking, TextInput } from 'react-native';

import { openURL } from '../shims/linking';

import { letGo } from './hands';
import { say } from './launch';

// react-native-web has it under an older name.
const typing = TextInput.State as unknown as Record<string, unknown>;
typing.currentlyFocusedInput ??= typing.currentlyFocusedField;

// Only Android says when its shade is pulled over an app.
const listen = AppState.addEventListener.bind(AppState);
AppState.addEventListener = (what, heard) => (what === 'change' ? listen(what, heard) : { remove() {} });

// The cards' long page is as wide as all of them, but each still belongs on a phone.
if (location.search === '?cards') Object.defineProperty(window, 'visualViewport', { value: Object.assign(new EventTarget(), { width: 412, height: 740, scale: 1 }) });

Linking.openURL = openURL;

/** There's no Android to ask with: the last button is what you were after, as it is there. */
Alert.alert = (title, message, buttons) => {
  const yes = buttons?.findLast((button) => button.style !== 'cancel');
  if (!yes) say(message ?? title);
  else if (window.confirm([title, message].filter(Boolean).join('\n\n'))) yes.onPress?.();
};

/** Until you touch it, the phone in the page takes no typing: that would take the keyboard, and the page's place, from you. */
let touched = window === window.parent;
window.addEventListener('pointerdown', (event) => {
  if (!event.isTrusted) return;
  touched = true;
  letGo();
}, true);
const focus = HTMLElement.prototype.focus;
HTMLElement.prototype.focus = function () {
  if (touched) focus.call(this, { preventScroll: true });
};
window.addEventListener('contextmenu', (event) => event.preventDefault());

const style = document.createElement('style');
style.textContent = `
  html, body { overscroll-behavior: ${window === window.parent ? 'none' : 'auto'}; -webkit-tap-highlight-color: transparent; }
  body { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  * { scrollbar-width: none; }
  img { -webkit-user-drag: none; }
  /* What can be dragged takes every touch for itself. On a page that scrolls, up and down are the page's. */
  [data-scrolls] [style*='touch-action: none'] { touch-action: pan-y !important; }
`;
document.head.append(style);
