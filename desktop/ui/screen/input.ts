import { host, type ScreenAt, type ScreenInput } from '../link/host';

/** Android's numbers for keys (KeyEvent). */
export const KEYS = { home: 3, louder: 24, quieter: 25, power: 26, recents: 187, paste: 279 } as const;

const SPECIAL: Record<string, number> = {
  ArrowUp: 19, ArrowDown: 20, ArrowLeft: 21, ArrowRight: 22, Tab: 61, Enter: 66, Backspace: 67, PageUp: 92, PageDown: 93, Delete: 112, Home: 122, End: 123,
};
const FIRST_LETTER = 29;
const SHIFT = 0x1;
const CTRL = 0x1000;

let waiting: ScreenInput[] = [];
let sending = false;

/** Only the last place matters of two moves alike. */
const overtakes = (now: ScreenInput, last: ScreenInput | undefined) =>
  (now.do === 'touch' && now.press === 'move' && last?.do === 'touch' && last.press === 'move' && last.finger === now.finger) ||
  (now.do === 'mouse' && now.press === 'move' && last?.do === 'mouse' && last.press === 'move' && last.buttons === now.buttons);

const backs = new Set<() => void>();

/** Hears each time Back is pressed, whichever way. */
export function onBack(heard: () => void): () => void {
  backs.add(heard);
  return () => void backs.delete(heard);
}

/** One lot at a time, in order. Where the mouse went meanwhile only matters for its last place. */
export function send(...inputs: ScreenInput[]): void {
  for (const input of inputs) {
    if (overtakes(input, waiting.at(-1))) waiting.pop();
    waiting.push(input);
    if (input.do === 'back' && input.press === 'up') for (const heard of backs) heard();
  }
  void flush();
}

async function flush() {
  if (sending) return;
  sending = true;
  while (waiting.length > 0) {
    const now = waiting;
    waiting = [];
    // Not connected? The window says so itself.
    await host.call('screen_input', { inputs: now }).catch(() => {});
  }
  sending = false;
}

export const press = (code: number, meta = 0): void => send({ do: 'key', press: 'down', code, repeat: 0, meta }, { do: 'key', press: 'up', code, repeat: 0, meta });
export const back = (): void => send({ do: 'back', press: 'down' }, { do: 'back', press: 'up' });

/** Its size as it was sent, not as it's shown. */
export interface Size {
  width: number;
  height: number;
}

type Handlers = { [E in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[E]) => void };

/** Where on the picture that is. */
function placeOn(canvas: HTMLCanvasElement, real: Size | null, event: MouseEvent): ScreenAt | null {
  const room = canvas.getBoundingClientRect();
  if (!real || room.width === 0) return null;
  // Never stretched: when its shape isn't the canvas's, such as while a desktop is changing size, there's room beside it.
  const scale = Math.min(room.width / real.width, room.height / real.height);
  const shown = { width: real.width * scale, height: real.height * scale, left: 0, top: 0 };
  shown.left = room.left + (room.width - shown.width) / 2;
  shown.top = room.top + (room.height - shown.height) / 2;
  const along = (from: number, length: number, most: number) => Math.min(most - 1, Math.max(0, Math.round((from / length) * most)));
  return { x: along(event.clientX - shown.left, shown.width, real.width), y: along(event.clientY - shown.top, shown.height, real.height), ...real };
}

/** What's the same however the mouse is meant. Returns how to stop. */
function follow(canvas: HTMLCanvasElement, size: () => Size | null, more: Handlers): () => void {
  const handlers: Handlers = {
    contextmenu: (event) => event.preventDefault(),
    wheel: (event) => {
      event.preventDefault();
      const at = placeOn(canvas, size(), event);
      const notch = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 100 : 3;
      if (at) send({ do: 'scroll', at, across: -event.deltaX / notch, down: -event.deltaY / notch });
    },
    ...more,
  };
  const all = Object.entries(handlers) as [string, EventListener][];
  for (const [name, handler] of all) canvas.addEventListener(name, handler, { passive: false });
  return () => {
    for (const [name, handler] of all) canvas.removeEventListener(name, handler);
  };
}

/** On a desktop the mouse is a mouse: it hovers, and its right button is a right click. A browser and Android number the buttons alike. */
export function followPointer(canvas: HTMLCanvasElement, size: () => Size | null): () => void {
  const NUMBERS = [1, 4, 2];
  // One at a time. A second one pressed meanwhile is let be.
  let held = 0;
  const say = (press: 'down' | 'up' | 'move', event: PointerEvent, button: number) => {
    const at = placeOn(canvas, size(), event);
    if (at) send({ do: 'mouse', press, at, button, buttons: held });
  };
  const lift = (event: PointerEvent) => {
    const button = held;
    if (!button) return;
    held = 0;
    say('up', event, button);
  };
  return follow(canvas, size, {
    pointerdown: (event) => {
      const button = NUMBERS[event.button];
      event.preventDefault();
      if (held || !button) return;
      held = button;
      canvas.setPointerCapture(event.pointerId);
      say('down', event, button);
    },
    pointermove: (event) => say('move', event, 0),
    pointerup: lift,
    pointercancel: lift,
  });
}

/** On the phone's own screen the mouse is a finger. A right click is Back, and the middle button Home. */
export function followMouse(canvas: HTMLCanvasElement, size: () => Size | null): () => void {
  let held = false;
  const touch = (press: 'down' | 'up' | 'move', event: PointerEvent) => {
    const at = placeOn(canvas, size(), event);
    if (at) send({ do: 'touch', press, finger: 0, at });
  };
  const lift = (event: PointerEvent) => {
    if (!held) return;
    held = false;
    touch('up', event);
  };
  return follow(canvas, size, {
    pointerdown: (event) => {
      if (event.button === 2) return back();
      if (event.button === 1) {
        event.preventDefault();
        return press(KEYS.home);
      }
      if (event.button !== 0 || held) return;
      held = true;
      canvas.setPointerCapture(event.pointerId);
      touch('down', event);
    },
    pointermove: (event) => {
      if (held) touch('move', event);
    },
    pointerup: (event) => {
      if (event.button === 0) lift(event);
    },
    pointercancel: lift,
  });
}

const MAC = /Mac/.test(navigator.userAgent);

/** Typing goes to the phone, unless it's for something of this window's own. `say`: something to tell you, or nothing any more. */
export function followKeys(say: (words: string | null) => void): () => void {
  const mine = ({ target }: { target: EventTarget | null }) => document.querySelector('[data-asks]') !== null || (target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(target.tagName));
  /** How to let go of each key that's held on the phone, by where it is on the keyboard. What it was sent as can't be worked out again as it comes up: Ctrl may have come up first. */
  const held = new Map<string, () => void>();
  const letGo = () => {
    for (const release of held.values()) release();
    held.clear();
  };
  const up = (event: KeyboardEvent) => {
    const release = held.get(event.code);
    // One that went down here comes up here, and one that closed a sheet doesn't.
    if (!release) return;
    event.preventDefault();
    held.delete(event.code);
    release();
  };
  const down = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || mine(event) || event.altKey) return;
    // With the Windows key it's for Windows. On a Mac that's Cmd, which is its Ctrl.
    if (event.metaKey && !MAC) return;
    const ctrl = event.ctrlKey || event.metaKey;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (event.repeat) return;
      held.set(event.code, () => send({ do: 'back', press: 'up' }));
      send({ do: 'back', press: 'down' });
      return;
    }
    // That one comes as a `paste`, with what's on this computer's clipboard.
    if (event.code === 'KeyV' && ctrl) return;
    const code = ctrl && /^Key[A-Z]$/.test(event.code) ? FIRST_LETTER + event.code.charCodeAt(3) - 65 : SPECIAL[event.key];
    if (code !== undefined) {
      event.preventDefault();
      const meta = (event.shiftKey ? SHIFT : 0) | (ctrl ? CTRL : 0);
      held.set(event.code, () => send({ do: 'key', press: 'up', code, repeat: 0, meta: 0 }));
      send({ do: 'key', press: 'down', code, repeat: event.repeat ? 1 : 0, meta });
    } else if (ctrl || /^F\d+$/.test(event.key)) {
      // F11 is this window's.
      if (event.key === 'F11') return;
      // Nor are they for the web view, which would start over with some, or print.
      event.preventDefault();
    } else if ([...event.key].length === 1) {
      event.preventDefault();
      // Android has keys for these letters only. Anything else has to be pasted.
      send(/^[ -~]$/.test(event.key) ? { do: 'text', text: event.key } : { do: 'paste', text: event.key });
    }
  };
  let pasting = false;
  /** It has to be on the phone before the app there can be told to paste it. */
  const pastePicture = async () => {
    if (pasting) return;
    pasting = true;
    // Only if it takes long enough to wonder.
    const slow = setTimeout(() => say('Sending that picture to your phone…'), 500);
    try {
      await host.call('paste_picture');
      press(KEYS.paste);
      say(null);
    } catch (e) {
      say(`${String(e)}.`);
    } finally {
      clearTimeout(slow);
      pasting = false;
    }
  };
  const paste = (event: ClipboardEvent) => {
    const text = event.clipboardData?.getData('text/plain');
    if (mine(event)) return;
    if (text) {
      event.preventDefault();
      send({ do: 'paste', text });
    } else if ([...(event.clipboardData?.items ?? [])].some(({ type }) => type.startsWith('image/'))) {
      event.preventDefault();
      void pastePicture();
    }
  };
  /** A button you've clicked would take the next space or Enter you type as another click: Maximise would keep going back and forth. */
  const free = () => {
    const { activeElement: on } = document;
    if (on instanceof HTMLElement && !mine({ target: on })) on.blur();
  };
  free();
  // On its way down: buttons keep their clicks to themselves.
  window.addEventListener('click', free, true);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('paste', paste);
  // It isn't told of what comes up while you're in another window.
  window.addEventListener('blur', letGo);
  return () => {
    letGo();
    window.removeEventListener('click', free, true);
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('paste', paste);
    window.removeEventListener('blur', letGo);
  };
}
