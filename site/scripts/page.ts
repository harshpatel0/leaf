/** What the first page's scripts share. */
export const $ = <T extends HTMLElement = HTMLElement>(what: string, from: ParentNode = document) => from.querySelector<T>(what)!;
export const $$ = <T extends HTMLElement = HTMLElement>(what: string, from: ParentNode = document) => [...from.querySelectorAll<T>(what)];
export const still = matchMedia('(prefers-reduced-motion: reduce)');
/** The browser moves things along with the page by itself (style.css), so it keeps up while Leaf is busy. If not, scripts do. */
export const glides = CSS.supports('animation-timeline: scroll()');
/** Whether something is on the screen, or nearly. What isn't needn't be drawn. */
export const nearby = (what: Element, tell: (near: boolean) => void) => new IntersectionObserver((seen) => tell(seen.at(-1)!.isIntersecting), { rootMargin: '25% 0px' }).observe(what);
export const wait = (ms: number) => new Promise((done) => setTimeout(done, still.matches ? 0 : ms));
