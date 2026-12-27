/** What the first page's scripts share. */
export const $ = <T extends HTMLElement = HTMLElement>(what: string, from: ParentNode = document) => from.querySelector<T>(what)!;
export const $$ = <T extends HTMLElement = HTMLElement>(what: string, from: ParentNode = document) => [...from.querySelectorAll<T>(what)];
export const still = matchMedia('(prefers-reduced-motion: reduce)');
export const wait = (ms: number) => new Promise((done) => setTimeout(done, still.matches ? 0 : ms));
