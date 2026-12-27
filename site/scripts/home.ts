/** The first page: a phone to try that follows along as you scroll, and three things LeafDesk does. */

const $ = <T extends HTMLElement = HTMLElement>(what: string, from: ParentNode = document) => from.querySelector<T>(what)!;
const $$ = <T extends HTMLElement = HTMLElement>(what: string, from: ParentNode = document) => [...from.querySelectorAll<T>(what)];
const still = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms: number) => new Promise((done) => setTimeout(done, still.matches ? 0 : ms));
const clamp = (n: number) => Math.min(1, Math.max(0, n));

// ---------------------------------------------------------------- the phone

const phone = $('#phone');
const PAGES = ['root', 'tiles', 'drawer'] as const;
type PageName = (typeof PAGES)[number];

function turnTo(page: PageName): void {
  phone.dataset.page = page;
  for (const one of $$('.page', phone)) one.inert = one.dataset.is !== page;
  for (const dot of $$('[data-to]')) dot.setAttribute('aria-pressed', String(dot.dataset.to === page));
  $('[data-hint]').textContent = page === 'root' ? 'Type a command' : 'Tap to search for apps';
}

const drawers = $$('.drawer', phone);
function openDrawer(which: HTMLElement | null): void {
  for (const drawer of drawers) {
    const open = drawer === which;
    drawer.classList.toggle('open', open);
    drawer.firstElementChild!.setAttribute('aria-expanded', String(open));
    $('.apps', drawer).inert = !open;
  }
}
for (const drawer of drawers) drawer.firstElementChild!.addEventListener('click', () => openDrawer(drawer.classList.contains('open') ? null : drawer));

const breath = $('[data-breath]');
const opened = $('[data-opened]');
const go = $<HTMLButtonElement>('[data-continue]');
let counting: ReturnType<typeof setInterval> | undefined;

function breathe(on: boolean): void {
  clearInterval(counting);
  breath.classList.toggle('on', on);
  breath.inert = !on;
  if (!on) return;
  let left = 4;
  const say = () => {
    go.disabled = left > 0;
    go.textContent = left > 0 ? `Continue in ${left}` : 'Continue';
    if (left-- <= 0) clearInterval(counting);
  };
  say();
  counting = setInterval(say, 1000);
}

function open(app: HTMLElement | null): void {
  opened.classList.toggle('on', app !== null);
  opened.inert = app === null;
  if (!app) return;
  $('[data-opened-icon]').replaceChildren($('svg', app).cloneNode(true));
  $('[data-opened-name]').textContent = app.dataset.app!;
}
const goHome = () => (breathe(false), open(null), write(false));

let wanted: HTMLElement | null = null;
for (const app of $$('[data-app]', phone)) app.addEventListener('click', () => {
  if (app.dataset.pull === undefined) return open(app);
  wanted = app;
  breathe(true);
});
go.addEventListener('click', () => (breathe(false), open(wanted ?? $('[data-pull]'))));
for (const home of $$('[data-home]')) home.addEventListener('click', goHome);

for (const tick of $$('.tick', phone)) tick.addEventListener('click', () => {
  tick.setAttribute('aria-pressed', String(tick.getAttribute('aria-pressed') !== 'true'));
  $('[data-left]').textContent = String($$('.tick[aria-pressed=false]', phone).length);
});

const timer = $('[data-timer]');
const start = $('[data-start]');
let running: ReturnType<typeof setInterval> | undefined;
let seconds = 300;
const tell = () => (timer.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
start.addEventListener('click', () => {
  if (running) running = void clearInterval(running);
  else running = setInterval(() => {
    seconds = seconds > 0 ? seconds - 1 : 300;
    tell();
  }, 1000);
  start.textContent = running ? 'Pause' : 'Start';
});

// At a Glance: tap the card to open it out, then Reply, as in Leaf (GlanceStrip and ReplyBox).
const ANSWER = 'Yep, 11 ferry';
const glanceCard = $('[data-glance]');
const expand = $('[data-expand]');
const said = $('[data-said]');
const ASKED = said.textContent!;
const writing = $('[data-writing]');
const typedReply = $('[data-typed]');
const send = $<HTMLButtonElement>('[data-send]');
/** Goes up whenever the reply box opens or closes, so typing for an earlier one stops. */
let turn = 0;

for (const letters of ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', ' ']) {
  const row = document.createElement('div');
  row.append(...[...letters].map((key) => Object.assign(document.createElement('i'), { textContent: key })));
  $('[data-keys]').append(row);
}
const keys = $$('i', $('[data-keys]'));

function openOut(on: boolean): void {
  glanceCard.classList.toggle('out', on);
  expand.setAttribute('aria-expanded', String(on));
  $('.more', glanceCard).inert = !on;
}
function hint(text: string): void {
  typedReply.textContent = text;
  typedReply.classList.add('hint');
  send.disabled = true;
}
function write(on: boolean): void {
  turn++;
  writing.classList.toggle('on', on);
  writing.inert = !on;
  glanceCard.classList.toggle('lifted', on);
  if (on) void typeReply(turn);
}
async function typeReply(mine: number): Promise<void> {
  const byKeyboard = $('[data-write]').matches(':focus-visible');
  hint('Reply');
  await wait(650);
  for (let i = 1; i <= ANSWER.length; i++) {
    if (mine !== turn) return;
    const key = keys.find((one) => one.textContent === ANSWER[i - 1].toLowerCase());
    typedReply.classList.remove('hint');
    typedReply.textContent = ANSWER.slice(0, i);
    key?.classList.add('down');
    await wait(75);
    key?.classList.remove('down');
  }
  if (mine !== turn) return;
  send.disabled = false;
  if (byKeyboard) send.focus({ preventScroll: true });
}
function glance(on: boolean): void {
  write(false);
  openOut(false);
  glanceCard.classList.toggle('on', on);
  glanceCard.inert = !on;
  if (on) said.textContent = ASKED;
}
expand.addEventListener('click', () => openOut(!glanceCard.classList.contains('out')));
$('[data-write]').addEventListener('click', () => write(true));
$('[data-unwrite]').addEventListener('click', () => write(false));
send.addEventListener('click', async () => {
  const mine = turn;
  hint('Sent');
  said.textContent = `You: ${ANSWER}`;
  await new Promise((done) => setTimeout(done, 1100));
  if (mine !== turn) return;
  write(false);
  openOut(false);
});

for (const dot of $$('[data-to]')) dot.addEventListener('click', () => (goHome(), turnTo(dot.dataset.to as PageName)));

// A swipe, or a drag with a mouse.
let from: { x: number; y: number; card: boolean } | null = null;
let swiped = false;
phone.addEventListener('pointerdown', ({ clientX: x, clientY: y, target }) => ((from = { x, y, card: glanceCard.contains(target as Node) }), (swiped = false)));
addEventListener('pointerup', ({ clientX, clientY }) => {
  if (!from) return;
  const [x, y, card] = [clientX - from.x, clientY - from.y, from.card];
  from = null;
  if (Math.abs(x) < 40 || Math.abs(x) < Math.abs(y)) return;
  swiped = true;
  if (writing.classList.contains('on')) return;
  // Swiped right, the card goes away.
  if (card && x > 0) return glance(false);
  turnTo(PAGES[Math.min(2, Math.max(0, PAGES.indexOf(phone.dataset.page as PageName) - Math.sign(x)))]);
});
addEventListener('pointercancel', () => (from = null));
// What a drag ends on isn't a tap.
phone.addEventListener('click', (e) => {
  if (swiped) e.stopPropagation();
  swiped = false;
}, true);

const press = (all: HTMLElement[], one: HTMLElement) => all.forEach((each) => each.setAttribute('aria-pressed', String(each === one)));
const themes = $$('[data-theme]', $('.themes'));
function wear(theme: string): void {
  document.body.dataset.theme = theme;
  press(themes, themes.find((one) => one.dataset.theme === theme)!);
}
for (const one of themes) one.addEventListener('click', () => wear(one.dataset.theme!));
const accents = $$('[data-accent]');
for (const one of accents) {
  one.style.background = one.dataset.accent!;
  one.addEventListener('click', () => (document.body.style.setProperty('--accent', one.dataset.accent!), press(accents, one)));
}
press(accents, accents[0]);
wear('dark');

/** How the phone is at each step. After that it's yours, until the next one. */
const STEPS: Record<string, () => void> = {
  start: () => turnTo('tiles'),
  tiles: () => (turnTo('tiles'), openDrawer(drawers[0])),
  root: () => turnTo('root'),
  glance: () => (turnTo('tiles'), glance(true)),
  breath: () => (turnTo('tiles'), (wanted = null), breathe(true)),
  theme: () => (turnTo('tiles'), openDrawer(drawers[1])),
};
let at = '';
function stepTo(step: string): void {
  if (step === at) return;
  at = step;
  goHome();
  openDrawer(null);
  glance(false);
  STEPS[step]();
}
stepTo('start');

const now = new Date();
$('[data-clock]').textContent = `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`;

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

function follow(): void {
  const height = innerHeight;
  const small = innerWidth <= 860;
  // On a small screen the words are under the phone.
  const line = height * (small ? 0.8 : 0.55);
  stepTo((steps.findLast((step) => step.getBoundingClientRect().top < line) ?? steps[0]).dataset.step!);
  for (const step of steps) step.classList.toggle('now', step.dataset.step === at);
  for (const { words, spans } of lights) {
    const { top } = words.getBoundingClientRect();
    const lit = still.matches ? 1 : clamp((height * 0.88 - top) / (height * 0.42));
    spans.forEach((span, i) => span.classList.toggle('lit', lit * spans.length > i));
  }
  for (const grow of grows) {
    const { top } = grow.getBoundingClientRect();
    grow.style.setProperty('--grown', String(still.matches ? 1 : clamp((height - top) / (height * 0.75))));
  }
  // It leans as the stage arrives and leaves.
  const { bottom } = hold.parentElement!.getBoundingClientRect();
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
  const small = innerWidth <= 860;
  phone.style.setProperty('--size', String(Math.min((innerHeight * (small ? 0.62 : 0.8)) / 780, 1)));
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
