/**
 * How things move in LeafDesk's windows. Moving.tsx has the parts that use it. Nothing here changes what's on screen in the end,
 * and none of it runs for someone whose computer is set to show fewer animations.
 */

export const MS = { quick: 130, usual: 240, page: 320 };
export const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

const fewer = window.matchMedia('(prefers-reduced-motion: reduce)');
export const still = (): boolean => fewer.matches || document.hidden;

export type Way = 'pop' | 'rise' | 'fade';

const FROM: Record<Way, Keyframe> = {
  pop: { transform: 'scale(0.95)' },
  rise: { transform: 'translateY(14px)' },
  fade: {},
};

/** From these to how it is. */
export function from(what: Element, start: Keyframe, ms = MS.usual): void {
  if (!still()) what.animate([start, {}], { duration: ms, easing: EASE });
}

/** Glass has no blur behind it while something around it is see-through, so that part is over quickly. */
export function arrive(what: Element, way: Way): void {
  from(what, { opacity: 0 }, MS.quick);
  if (way !== 'fade') from(what, FROM[way]);
}

/** A picture of something React is about to take away, to animate out. Take it while it's still in the page. */
export function copyOf(what: HTMLElement): HTMLElement {
  const copy = what.cloneNode(true) as HTMLElement;
  const [before, after] = [what, copy].map((all) => [all, ...all.querySelectorAll<HTMLElement>('*')]);
  const scrolled = before.flatMap((one, i) => (one.scrollTop || one.scrollLeft ? [{ to: after[i], top: one.scrollTop, left: one.scrollLeft }] : []));
  for (const one of after) {
    one.removeAttribute('id');
    // A question that's been answered (mouse.ts).
    one.removeAttribute('data-asks');
  }
  // They'd start playing again.
  copy.querySelectorAll('video').forEach((video) => video.remove());
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  scrolls.set(copy, () => scrolled.forEach(({ to, top, left }) => to.scrollTo({ top, left, behavior: 'instant' })));
  return copy;
}

const scrolls = new WeakMap<HTMLElement, () => void>();

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Puts a copy where the real one was, and takes it away once it has gone to `end`. */
export function depart(copy: HTMLElement, into: HTMLElement, position: 'absolute' | 'fixed', at: Box, end: Keyframe, ms = MS.quick): void {
  Object.assign(copy.style, { position, left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px`, right: 'auto', bottom: 'auto', margin: '0', pointerEvents: 'none' });
  into.append(copy);
  scrolls.get(copy)?.();
  const gone = copy.animate([{}, end], { duration: ms, easing: EASE, fill: 'forwards' });
  gone.onfinish = gone.oncancel = () => copy.remove();
}

const style = document.createElement('style');
style.textContent = `
  @media (prefers-reduced-motion: no-preference) {
    [role="button"], [role="menuitem"] { transition: background-color 0.15s, opacity 0.15s; }
    [data-press] { transition: background-color 0.15s, opacity 0.15s, scale 0.15s; }
    [data-press]:active { scale: 0.88; }
    [data-inked] { transition: color 0.2s; }
    [data-grows] { transition: width 0.25s linear; }
  }
`;
document.head.append(style);
