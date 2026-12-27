/**
 * A finger for the tour to use: the touches a real one would make, so what moves is Leaf doing what it always does.
 * You can see where it is.
 */
const ID = 7707;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const frame = () => new Promise(requestAnimationFrame);

// The browser doesn't know this finger, and won't give what it touches its touches.
for (const name of ['setPointerCapture', 'releasePointerCapture'] as const) {
  const real = Element.prototype[name];
  Element.prototype[name] = function (id: number) {
    if (id !== ID) real.call(this, id);
  };
}

const dot = document.createElement('div');
dot.style.cssText = 'position:fixed;left:-22px;top:-22px;width:44px;height:44px;border-radius:50%;background:#fff6;border:2px solid #fffc;box-shadow:0 2px 12px #0005;pointer-events:none;z-index:99;opacity:0;transition:opacity .2s';

let busy = 0;
/** A real finger, or the tour moving on, has it let go. */
export const letGo = (): void => void (busy += 1);

/** Where some words are on the screen now. */
export function find(words: string): DOMRect | null {
  const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (all.nextNode()) {
    if (all.currentNode.textContent !== words) continue;
    const place = all.currentNode.parentElement!.getBoundingClientRect();
    if (place.left >= 0 && place.right <= innerWidth && place.top >= 30 && place.bottom <= innerHeight - 70) return place;
  }
  return null;
}

/** Drags from one place to another. */
export async function drag(from: [number, number], to: [number, number], ms: number): Promise<void> {
  const mine = (busy += 1);
  const on = document.elementFromPoint(...from);
  if (!on) return;
  document.body.append(dot);
  const at = (t: number): [number, number] => {
    const eased = 1 - (1 - t) ** 3;
    return [from[0] + (to[0] - from[0]) * eased, from[1] + (to[1] - from[1]) * eased];
  };
  const send = (type: string, [x, y]: [number, number]) => {
    dot.style.transform = `translate(${x}px, ${y}px)`;
    on.dispatchEvent(new PointerEvent(type, { pointerId: ID, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
  };
  send('pointermove', from);
  dot.style.opacity = '1';
  await wait(260);
  if (busy !== mine) return void (dot.style.opacity = '0');
  send('pointerdown', from);
  const start = performance.now();
  let t = 0;
  while (t < 1 && busy === mine) {
    await frame();
    t = Math.min(1, (performance.now() - start) / ms);
    send('pointermove', at(t));
  }
  send('pointerup', at(t));
  dot.style.opacity = '0';
}

/** Puts words in a field as typing does, so React hears. */
export function type(field: HTMLInputElement | HTMLTextAreaElement, words: string): void {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, words);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/** The field in whatever opened last, which is drawn last. */
export const newestField = () => [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].at(-1);
