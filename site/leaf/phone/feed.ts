/** Root opens at its newest card, at the bottom, and stays there until you scroll it. A browser keeps the top in place as the cards above settle. */
import { PageId } from '@/consts/pages';
import { useUiStore } from '@/data/uiStore';

let moved = false;
for (const what of ['pointerdown', 'wheel']) window.addEventListener(what, (event) => { if (event.isTrusted && useUiStore.getState().settledPage === PageId.Root) moved = true; }, { capture: true, passive: true });

/** The scrolling part of the page to the left, which is Root. */
const feed = () => [...document.querySelectorAll<HTMLElement>('div')].find((one) => one.scrollHeight > one.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(one).overflowY));

export function toNewest(): void {
  const one = feed();
  if (one) one.scrollTop = one.scrollHeight;
}

/** Once the cards are in. */
export async function startFeed(): Promise<void> {
  let one = feed();
  while (!one) {
    await new Promise((done) => setTimeout(done, 100));
    one = feed();
  }
  keepNewest(one);
  markScrolling(one);
}

function keepNewest(one: HTMLElement): void {
  if (!one.firstElementChild) return;
  new ResizeObserver(() => {
    if (!moved) one.scrollTop = one.scrollHeight;
  }).observe(one.firstElementChild);
}

/** Says which parts scroll just now (browser.ts styles them), so a finger can move them past everything that can be dragged. */
function markScrolling(one: HTMLElement): void {
  const probe = document.body.appendChild(document.createElement('div'));
  const scrolls = [...one.classList].find((name) => ((probe.className = name), getComputedStyle(probe).overflowY === 'auto'));
  probe.remove();
  if (!scrolls) return;
  const all = document.getElementsByClassName(scrolls);
  const look = () => {
    for (const each of all) each.toggleAttribute('data-scrolls', each.scrollHeight > each.clientHeight + 4);
  };
  look();
  setInterval(look, 700);
}

// Held first and then moved: it's being picked up, so the page stays put.
let down = 0;
let still = true;
window.addEventListener('touchstart', () => ((down = Date.now()), (still = true)), { capture: true, passive: true });
window.addEventListener('touchmove', (event) => {
  if (still && Date.now() - down < 380) still = false;
  if (still && event.cancelable) event.preventDefault();
}, { capture: true, passive: false });
