/** The first page: Leaf itself (site/leaf) following along as you scroll (or swipe, on a phone), and three things LeafDesk does. */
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
/** Nothing moves with the page on a phone. The steps are side by side there, to swipe through. */
const isSmall = () => innerWidth <= 860;
const row = $('.steps');
const turns = steps.map((step, i) => {
  const turn = Object.assign(document.createElement('button'), { type: 'button', ariaLabel: $('h1, h2', step).textContent });
  turn.addEventListener('click', () => row.scrollTo({ left: i * row.clientWidth, behavior: still.matches ? 'instant' : 'smooth' }));
  return turn;
});
$('.turns').replaceChildren(...turns);

function follow(): void {
  const height = innerHeight;
  const small = isSmall();
  if (small) stepTo(steps[Math.round(row.scrollLeft / row.clientWidth)].dataset.step!);
  else stepTo((steps.findLast((step) => step.getBoundingClientRect().top < height * 0.55) ?? steps[0]).dataset.step!);
  for (const step of steps) step.classList.toggle('now', step.dataset.step === at);
  press(turns, turns[steps.findIndex((step) => step.dataset.step === at)]);
  for (const { words, spans } of lights) {
    const { top } = words.getBoundingClientRect();
    const lit = still.matches || small ? 1 : clamp((height * 0.88 - top) / (height * 0.42));
    spans.forEach((span, i) => span.classList.toggle('lit', lit * spans.length > i));
  }
  if (glides) return;
  const flat = still.matches || small;
  for (const grow of grows) {
    const { top } = grow.getBoundingClientRect();
    grow.style.setProperty('--grown', String(flat ? 1 : clamp((height - top) / (height * 0.75))));
  }
  // It leans as the stage arrives and leaves.
  const { bottom } = stage.getBoundingClientRect();
  phone.style.setProperty('--lean', String(flat ? 0 : clamp(scrollY / (height * 0.7)) - 1));
  phone.style.setProperty('--leaving', String(flat ? 0 : 1 - clamp((bottom - height * 0.4) / (height * 0.6))));
}

let asked = false;
const soon = () => {
  if (asked) return;
  asked = true;
  requestAnimationFrame(() => ((asked = false), follow()));
};
function fit(): void {
  // Beside the words there's the bar under it; on a small screen, the words as well. The stage, unlike the window, stays as tall
  // when a phone's address bar comes and goes.
  fitPhone(isSmall() ? Math.min(stage.offsetHeight * 0.62, stage.offsetHeight - 312) : hold.offsetHeight - 124);
  follow();
}
addEventListener('scroll', soon, { passive: true });
row.addEventListener('scroll', soon, { passive: true });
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
if (!still.matches && !isSmall()) {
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
