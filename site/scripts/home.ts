/** The first page: Leaf itself (site/leaf) following along as you scroll, and three things LeafDesk does. */
import type { Tour } from '../leaf/phone/tour';

import { $, $$, glides, still, wait } from './page';
import { wearCards } from './bento';
import { fit as fitPhone, open, phone } from './phone';

const clamp = (n: number) => Math.min(1, Math.max(0, n));
let leaf: Tour | null = null;

for (const dot of $$('[data-to]')) dot.addEventListener('click', () => (leaf?.home(), leaf?.page(dot.dataset.to as 'root')));

const press = (all: HTMLElement[], one: HTMLElement | undefined) => all.forEach((each) => each.setAttribute('aria-pressed', String(each === one)));
const themes = $$('[data-theme]', $('.themes'));
/** The page wears what the phone does. */
function wear(theme: string): void {
  document.body.dataset.theme = theme;
  wearCards({ theme: theme as 'dark' });
  press(themes, themes.find((one) => one.dataset.theme === theme));
}
for (const one of themes) one.addEventListener('click', () => (wear(one.dataset.theme!), leaf?.wear({ theme: one.dataset.theme as 'dark' })));
const accents = $$('[data-accent]');
for (const one of accents) {
  const accent = one.dataset.accent!;
  one.style.background = accent;
  one.addEventListener('click', () => (document.body.style.setProperty('--accent', accent), press(accents, one), leaf?.wear({ accent }), wearCards({ accent })));
}
press(accents, accents[0]);
wear('dark');

/** How the phone is at each step. After that it's yours, until the next one. What you've changed stays changed. */
const STEPS: Record<string, (leaf: Tour) => unknown> = {
  start: (leaf) => leaf.page('tiles'),
  tiles: (leaf) => (leaf.page('tiles'), leaf.drawer(0)),
  search: (leaf) => (leaf.page('tiles'), leaf.search('ma')),
  root: (leaf) => leaf.page('root'),
  slide: (leaf) => (leaf.page('root'), leaf.slide('Today')),
  ask: (leaf) => (leaf.page('root'), leaf.ask('What’s on today?')),
  glance: (leaf) => (leaf.page('tiles'), leaf.message()),
  breath: (leaf) => (leaf.page('tiles'), leaf.breathe()),
  theme: (leaf) => (leaf.page('tiles'), leaf.drawer(1)),
};
let at = '';
let shown = 'start';
let settling = 0;
function stepTo(step: string): void {
  if (step === at) return;
  at = step;
  // Leaf waits for you to stop at one, rather than acting out all those you flick past.
  clearTimeout(settling);
  settling = setTimeout(show, 140);
}
function show(): void {
  if (!leaf || at === shown) return;
  shown = at;
  leaf.home();
  STEPS[at](leaf);
}
void open().then((opened) => {
  leaf = opened;
  leaf.onTheme(wear);
  show();
});

// ---------------------------------------------------------------- scrolling

for (const words of $$('[data-light]')) {
  const text = words.textContent!;
  words.setAttribute('aria-label', text);
  words.replaceChildren(...text.split(' ').flatMap((word) => [Object.assign(document.createElement('span'), { textContent: word }), ' ']));
}

const steps = $$('[data-step]');
const lights = $$('[data-light]').map((words) => ({ words, spans: $$('span', words) }));
const grows = $$('[data-grow]');
const hold = $('.hold');
const stage = hold.parentElement!;
const isSmall = () => innerWidth <= 860;

function follow(): void {
  const height = innerHeight;
  const { top: begins, bottom, height: long } = stage.getBoundingClientRect();
  if (isSmall()) {
    // The words take turns in one place, and share out the way down.
    const along = clamp(-begins / (long - hold.offsetHeight));
    stepTo(steps[Math.min(steps.length - 1, Math.floor(along * steps.length))].dataset.step!);
  } else stepTo((steps.findLast((step) => step.getBoundingClientRect().top < height * 0.55) ?? steps[0]).dataset.step!);
  for (const step of steps) step.classList.toggle('now', step.dataset.step === at);
  for (const { words, spans } of lights) {
    const { top } = words.getBoundingClientRect();
    const lit = still.matches ? 1 : clamp((height * 0.88 - top) / (height * 0.42));
    spans.forEach((span, i) => span.classList.toggle('lit', lit * spans.length > i));
  }
  if (glides) return;
  for (const grow of grows) {
    const { top } = grow.getBoundingClientRect();
    grow.style.setProperty('--grown', String(still.matches ? 1 : clamp((height - top) / (height * 0.75))));
  }
  // It leans as the stage arrives and leaves.
  phone.style.setProperty('--lean', String(still.matches ? 0 : clamp(scrollY / (height * 0.7)) - 1));
  phone.style.setProperty('--leaving', String(still.matches ? 0 : 1 - clamp((bottom - height * 0.4) / (height * 0.6))));
}

let asked = false;
const soon = () => {
  if (asked) return;
  asked = true;
  requestAnimationFrame(() => ((asked = false), follow()));
};
function fit(): void {
  // Beside the words there's the bar under it; on a small screen, the words as well. The stage's height, unlike the window's, stays
  // the same when a phone's address bar comes and goes.
  fitPhone(isSmall() ? Math.min(hold.offsetHeight * 0.62, hold.offsetHeight - 290) : hold.offsetHeight - 124);
  follow();
}
addEventListener('scroll', soon, { passive: true });
addEventListener('resize', fit);
fit();

// ---------------------------------------------------------------- LeafDesk's three

const PLAY: Record<string, (moment: HTMLElement) => Promise<void>> = {
  async code(moment) {
    const boxes = $$('.boxes i', moment);
    boxes.forEach((box) => (box.textContent = ''));
    $('[data-do]', moment).textContent = 'Copied';
    await wait(500);
    for (const [i, box] of boxes.entries()) {
      box.textContent = '482913'[i];
      await wait(90);
    }
    await wait(1800);
    $('[data-do]', moment).textContent = 'Copy';
  },
  async shot(moment) {
    moment.classList.remove('done');
    moment.classList.add('flash');
    await wait(450);
    moment.classList.remove('flash');
    moment.classList.add('done');
  },
  async reply(moment) {
    const line = $('[data-line]', moment);
    const field = $('[data-field]', moment);
    moment.classList.add('typing');
    for (let i = 1; i <= 'Yes please'.length; i++) {
      field.textContent = 'Yes please'.slice(0, i);
      await wait(70);
    }
    await wait(500);
    moment.classList.remove('typing');
    field.textContent = 'Reply';
    line.textContent = 'You: Yes please';
    moment.classList.add('sent');
    await wait(1700);
    moment.classList.add('gone');
    await wait(2600);
    moment.classList.remove('sent', 'gone');
    line.textContent = 'Shall I bring the esky?';
  },
};
const busy = new Set<HTMLElement>();
async function play(moment: HTMLElement): Promise<void> {
  if (busy.has(moment)) return;
  busy.add(moment);
  await PLAY[moment.dataset.moment!](moment);
  busy.delete(moment);
}
const arrived = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) if (isIntersecting) {
    arrived.unobserve(target);
    setTimeout(() => void play(target as HTMLElement), 600);
  }
}, { threshold: 0.7 });
for (const moment of $$('[data-moment]')) {
  arrived.observe(moment);
  $('[data-do]', moment).addEventListener('click', () => void play(moment));
}

const typed = $('[data-type]');
const whole = typed.textContent!;
if (!still.matches) {
  typed.textContent = '';
  new IntersectionObserver(async ([entry], seen) => {
    if (!entry.isIntersecting) return;
    seen.disconnect();
    for (let i = 0; i <= whole.length; i += 2) {
      typed.textContent = whole.slice(0, i);
      await wait(24);
    }
    typed.textContent = whole;
  }, { threshold: 0.6 }).observe(typed);
}
