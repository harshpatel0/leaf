/** All of Leaf's cards, in a row to slide along. They're real ones that work, in a second frame that arrives as you get near it. */
import type { Tour } from '../leaf/phone/tour';

import { $, $$, nearby, still } from './page';

const box = $('.bento');
const frame = $<HTMLIFrameElement>('iframe', box);
const look: Parameters<Tour['wear']>[0] = {};
let leaf: Tour | null = null;

/** The cards wear what the phone does. */
export function wearCards(more: typeof look): void {
  Object.assign(look, more);
  leaf?.wear(more);
}

addEventListener('message', ({ source, data }) => {
  if (source !== frame.contentWindow) return;
  // One opened or closed: it takes the room it needs.
  if (data.tall) frame.style.height = `${data.tall + 10}px`;
  if (data !== 'leaf') return;
  const inside = frame.contentWindow as unknown as { leaf: Tour; wide: number };
  frame.style.width = `${inside.wide}px`;
  leaf = inside.leaf;
  leaf.wear(look);
  box.classList.add('on');
});
nearby(box, (near) => (frame.style.visibility = near ? '' : 'hidden'));
new IntersectionObserver(([entry], seen) => {
  if (!entry.isIntersecting) return;
  seen.disconnect();
  frame.src = frame.dataset.src!;
}, { rootMargin: '120% 0px' }).observe(box);

for (const button of $$('[data-by]')) button.addEventListener('click', () => box.scrollBy({ left: Number(button.dataset.by) * Math.min(innerWidth * 0.8, 1050), behavior: still.matches ? 'instant' : 'smooth' }));
