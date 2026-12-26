import { convertFileSrc, isTauri } from '@tauri-apps/api/core';
import { Alert } from 'react-native';

import { host } from './link/host';
import { askYou } from './parts/Asking';

/** Set up before any of Leaf's own code runs. */

// react-native-web has no alerts, and nothing would happen.
Alert.alert = askYou;

/** So a closed-off window can hold a card's `fetch`: those services don't answer web pages, and nothing here may reach the network. */
const original = globalThis.fetch.bind(globalThis);

const decode = (base64: string) => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
/** These have no body, and a Response won't be made with one. */
const BARE = [204, 205, 304];

async function ask(request: Request): Promise<Response> {
  const body = request.method === 'GET' ? null : await request.text();
  const answer = await host.call('web', { question: { url: request.url, method: request.method, headers: [...request.headers], body } }).catch((e: unknown) => {
    // As a browser would say it.
    throw new TypeError(String(e));
  });
  const response = new Response(BARE.includes(answer.status) ? null : decode(answer.body), { status: answer.status, headers: answer.headers });
  // Cards look at where they ended up, to read what's beside it.
  return Object.defineProperty(response, 'url', { value: answer.url });
}

/** Where Tauri itself carries messages to the Rust side: `http://ipc.localhost/` on Windows. Those must go as they are, or each would be sent as another. */
const messages = isTauri() ? convertFileSrc('', 'ipc') : null;

/** What Leaf's cards ask the internet goes through the Rust side (features/web.rs), which has your keys. Servers' cards have their own way out (shims/carry.ts). */
globalThis.fetch = (input, init) => {
  if (messages && String(input instanceof Request ? input.url : input).startsWith(messages)) return original(input, init);
  const request = new Request(input instanceof Request ? input : new URL(String(input), window.location.href), init);
  // Fonts and pictures that ship with LeafDesk.
  if (new URL(request.url).origin === window.location.origin) return original(request);
  const { signal } = request;
  return new Promise((resolve, reject) => {
    const stop = () => reject(new DOMException('Stopped', 'AbortError'));
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    ask(request).then(resolve, reject);
  });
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
  /* Set in App.tsx. */
  ::selection { background-color: var(--accent); color: var(--accent-ink); }
  * { scrollbar-width: thin; scrollbar-color: #8886 transparent; }
`;
document.head.append(style);

let lastInput = -Infinity;
for (const event of ['pointerdown', 'pointerup', 'keydown', 'input', 'paste', 'drop']) {
  window.addEventListener(event, () => (lastInput = performance.now()), { capture: true, passive: true });
}

/** Whether you just did something. A card also changes by itself (a timer ends), and that isn't an edit to send. */
export const justUsed = (): boolean => performance.now() - lastInput < 2000;
