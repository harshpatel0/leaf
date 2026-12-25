import { Alert } from 'react-native';

import { askYou } from './parts/Asking';

/** Set up before any of Leaf's own code runs. */

// react-native-web has no alerts, and nothing would happen.
Alert.alert = askYou;

// For Leaf's own cards, the phone asks the outside world, once, and passes on what it hears (docs/LEAFDESK.md, section 5).
// Servers' cards have their own way out (shims/carry.ts). A card that tries it from here is told there's no connection, as it would be on the phone.
const original = globalThis.fetch.bind(globalThis);
globalThis.fetch = (input) => {
  // Fonts and pictures that ship with LeafDesk are fine.
  const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
  return url.origin === window.location.origin ? original(input) : Promise.reject(new TypeError('LeafDesk makes no requests of its own'));
};

const style = document.createElement('style');
style.textContent = `
  /* Leaf paints a button's background as an absolutely placed layer. On Android what comes later is on top; in CSS a
     placed layer covers whatever isn't placed too. */
  svg, input, textarea, img { position: relative; }
  input, textarea { outline: none; }
  /* A browser makes every field about 20 letters wide; Android fits it to what's in it (the timer's hours, minutes, seconds). */
  input[maxlength="2"] { width: 2.5ch; }
  ::placeholder { opacity: 1; }
  * { scrollbar-width: thin; scrollbar-color: #8886 transparent; }
`;
document.head.append(style);

let lastInput = -Infinity;
for (const event of ['pointerdown', 'pointerup', 'keydown', 'input', 'paste', 'drop']) {
  window.addEventListener(event, () => (lastInput = performance.now()), { capture: true, passive: true });
}

/** Whether you just did something. A card also changes by itself (a timer ends), and that isn't an edit to send. */
export const justUsed = (): boolean => performance.now() - lastInput < 2000;
