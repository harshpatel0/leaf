/** A card you can write and use on the page. Leaf's own parser reads it, so it's turned down here for what Leaf would turn it down for. */
import { parseCard, viewOf, withNotes, type ListItem, type Part, type Tap, type ViewName } from '../../src/external/format';

const $ = <T extends HTMLElement = HTMLElement>(what: string) => document.querySelector<T>(what)!;
const base = document.body.dataset.base!;

const code = $<HTMLTextAreaElement>('#code');
const card = $('#card');
const told = $('#told');
const icon = $('#card-icon');
const title = $('#card-title');

type State = Record<string, unknown>;
interface Example {
  title: string;
  icon: string;
  state: State;
  draw(state: any): string;
  /** What its server would do about a tap. */
  tap(state: any, action: string, value: unknown, inputs: Record<string, string>): void;
}

const safe = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const EXAMPLES: Record<string, Example> = {
  water: {
    title: 'Water',
    icon: 'droplet',
    state: { glasses: 3 },
    draw: ({ glasses }) => `<card version="1">
  <text style="big">${glasses} of 8 glasses</text>
  <progress value="${glasses / 8}"/>
  <row>
    <button icon="plus" kind="main" action="drink">Add a glass</button>
    <button action="reset">Reset</button>
  </row>
</card>`,
    tap: (state, action) => (state.glasses = action === 'drink' ? Math.min(8, state.glasses + 1) : 0),
  },
  list: {
    title: 'Shopping',
    icon: 'shopping-cart',
    state: { things: { Bread: true, Mangoes: false, Milk: false } },
    draw: ({ things }) => `<card version="1">
  <list>
${Object.entries(things).map(([name, done]) => `    <item checked="${done}" action="tick" value="${safe(name)}">${safe(name)}</item>`).join('\n')}
  </list>
  <input id="new" placeholder="Something else" action="add"/>
</card>`,
    tap: (state, action, value, inputs) => {
      if (action === 'tick') state.things[String(value)] = !state.things[String(value)];
      const added = inputs.new?.trim();
      if (action === 'add' && added && Object.keys(state.things).length < 8) state.things[added] = false;
    },
  },
  home: {
    title: 'Home',
    icon: 'house',
    state: { lights: true, heat: 22 },
    draw: ({ lights, heat }) => `<card version="1">
  <grid columns="2">
    <stat label="Inside" value="${heat}°" icon="thermometer"/>
    <stat label="Solar" value="3.2 kW" icon="sun" tone="good"/>
  </grid>
  <chart type="bars" values="2,5,9,12,10,6,3"/>
  <switch on="${lights}" action="lights">Lights</switch>
  <stepper value="${heat}" min="16" max="28" unit="°" action="heat">Heater</stepper>
</card>`,
    tap: (state, action, value) => (state[action] = value),
  },
};

let example = EXAMPLES.water;
let state: State = {};
/** You've changed it, so there's no server that knows what its taps mean. */
let yours = false;

const el = (tag: string, className = '', ...inside: (Node | string)[]) => {
  const made = document.createElement(tag);
  made.className = className;
  made.append(...inside);
  return made;
};
const picture = (name: string) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `${base}icons.svg#${/^[\w-]+$/.test(name) ? name : 'box'}`);
  svg.append(use);
  return svg;
};

function tapped(tap: Tap, value: unknown = tap.value): void {
  if (tap.action === null) return;
  const inputs = Object.fromEntries([...card.querySelectorAll('input[data-id], textarea[data-id]')].map((field) => [(field as HTMLElement).dataset.id!, (field as HTMLInputElement).value]));
  const say = { action: tap.action, ...(value === null ? {} : { value }), ...(Object.keys(inputs).length ? { inputs } : {}) };
  told.replaceChildren(yours ? 'Leaf tells your server ' : 'Leaf told the server ', el('code', '', JSON.stringify(say)));
  if (yours) return;
  example.tap(state, tap.action, value, inputs);
  code.value = example.draw(state);
  draw();
}
const press = (tap: Tap | null, made: HTMLElement) => {
  if (tap) made.addEventListener('click', () => tapped(tap));
  return made;
};
const button = (className: string, tap: Tap | null, ...inside: (Node | string)[]) => {
  const made = press(tap, el('button', className, ...inside));
  made.setAttribute('type', 'button');
  return made;
};
const bar = (value: number) => {
  const made = el('div', 'c-bar', el('i'));
  made.style.setProperty('--value', String(value));
  return made;
};

function row(item: ListItem): HTMLElement {
  const tick = item.checked === null ? [] : [el('i', 'c-tick', ...(item.checked ? [picture('check')] : []))];
  const words = el('span', 'c-words', el('span', item.checked ? 'struck' : '', item.title), ...(item.detail ? [el('small', '', item.detail)] : []));
  const made = item.tap ? button('c-item', item.tap) : el('div', 'c-item');
  made.append(...tick, ...(item.icon ? [picture(item.icon)] : []), words, ...(item.badge ? [el('em', 'c-badge', item.badge)] : []), ...(item.trailing ? [el('small', '', item.trailing)] : []));
  if (item.checked !== null) made.setAttribute('aria-pressed', String(item.checked));
  return made;
}

function time(at: number, show: string): string {
  const seconds = Math.abs(Math.round((at - Date.now()) / 1000));
  if (show === 'clock') return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const words = seconds > 86_400 ? `${Math.floor(seconds / 86_400)} d` : seconds > 3600 ? `${Math.floor(seconds / 3600)} h` : `${Math.floor(seconds / 60)} min`;
  return show === 'ago' ? `${words} ago` : words;
}

/** As close to Leaf's own (src/root/widgets/remote) as a page needs. */
function part(p: Part): HTMLElement {
  const made = make(p);
  if (p.grow) made.classList.add('grows');
  if ('tone' in p) made.classList.add(`tone-${p.tone}`);
  return made;
}
function make(p: Part): HTMLElement {
  switch (p.type) {
    case 'column': return press(p.tap, el('div', 'c-column', ...p.children.map(part)));
    case 'row': return press(p.tap, el('div', `c-row${p.scroll ? ' scrolls' : ''}`, ...p.children.map(part)));
    case 'grid': {
      const made = el('div', 'c-grid', ...p.children.map(part));
      made.style.setProperty('--columns', String(p.columns));
      return made;
    }
    case 'box': return press(p.tap, el('div', 'c-box', ...p.children.map(part)));
    case 'text': {
      const spans = p.spans?.map((span) => el(span.code ? 'code' : span.bold ? 'b' : span.italic ? 'i' : span.strike ? 's' : 'span', '', span.text));
      const made = el('p', `c-text ${p.style}${p.bold ? ' bold' : ''}${p.strike ? ' struck' : ''}`, ...(spans ?? [p.text]));
      made.style.textAlign = p.align === 'centre' ? 'center' : p.align;
      return made;
    }
    case 'badge': return el('em', 'c-badge', p.text);
    case 'stat': return el('div', 'c-stat', el('small', '', ...(p.icon ? [picture(p.icon)] : []), p.label), el('strong', '', p.value), ...(p.change ? [el('small', '', p.change)] : []));
    case 'progress': return bar(p.value);
    case 'ring': {
      const made = el('div', 'c-ring', el('span', '', el('b', '', p.text ?? ''), ...(p.label ? [el('small', '', p.label)] : [])));
      made.style.setProperty('--value', String(p.value));
      return made;
    }
    case 'chart': {
      const span = p.max - p.min || 1;
      if (p.chart === 'bars') {
        return el('div', 'c-chart', ...p.values.map((value, i) => {
          const column = el('span', '', el('i'), ...(p.labels[i] ? [el('small', '', p.labels[i])] : []));
          column.style.setProperty('--value', String((value - p.min) / span));
          return column;
        }));
      }
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 40');
      svg.setAttribute('preserveAspectRatio', 'none');
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      line.setAttribute('points', p.values.map((value, i) => `${(i / Math.max(1, p.values.length - 1)) * 100},${37 - ((value - p.min) / span) * 34}`).join(' '));
      svg.append(line);
      return el('div', 'c-line', svg);
    }
    case 'icon': return el('span', 'c-icon', picture(p.name));
    // This page never fetches what a card names.
    case 'image': return el('div', 'c-image', picture('image'), el('small', '', p.alt || p.caption || 'A picture'));
    case 'list': return el('div', 'c-list', ...p.items.map(row));
    case 'button': return button(`c-button ${p.kind}`, p.tap, ...(p.icon ? [picture(p.icon)] : []), p.text);
    case 'link': {
      const made = el('a', '', p.text) as HTMLAnchorElement;
      made.href = p.url;
      made.rel = 'noopener nofollow';
      return made;
    }
    case 'input': {
      const field = el(p.lines > 1 ? 'textarea' : 'input') as HTMLInputElement;
      field.placeholder = p.placeholder;
      field.value = p.value;
      field.dataset.id = p.id;
      field.setAttribute('aria-label', p.label ?? (p.placeholder || p.id));
      const { tap } = p;
      if (tap) field.addEventListener('keydown', (e) => e.key === 'Enter' && p.lines === 1 && tapped(tap));
      return el('label', 'c-input', ...(p.label ? [el('small', '', p.label)] : []), el('span', '', field, ...(tap ? [button('', tap, picture('arrow-right'))] : [])));
    }
    case 'switch': {
      const made = button('c-switch', null, p.label, el('i'));
      made.setAttribute('role', 'switch');
      made.setAttribute('aria-checked', String(p.on));
      made.addEventListener('click', () => tapped(p.tap, !p.on));
      return made;
    }
    case 'choice': {
      const options = p.options.map(({ value, label }) => {
        const made = button('', { action: p.action, value }, label);
        made.setAttribute('aria-pressed', String(value === p.chosen));
        return made;
      });
      return el('div', 'c-choice', ...(p.label ? [el('small', '', p.label)] : []), ...options);
    }
    case 'slider': {
      const field = el('input') as HTMLInputElement;
      Object.assign(field, { type: 'range', min: String(p.min), max: String(p.max), step: String(p.step), value: String(p.value) });
      field.setAttribute('aria-label', p.label ?? 'Amount');
      field.addEventListener('change', () => tapped({ action: p.action, value: null }, Number(field.value)));
      return el('label', 'c-slider', el('span', '', p.label ?? '', el('small', '', `${p.value}${p.unit}`)), field);
    }
    case 'stepper': {
      const by = (step: number) => button('', { action: p.action, value: Math.min(p.max, Math.max(p.min, p.value + step)) }, picture(step < 0 ? 'minus' : 'plus'));
      return el('div', 'c-stepper', el('span', '', p.label ?? ''), by(-p.step), el('b', '', `${p.value}${p.unit}`), by(p.step));
    }
    case 'time': return el('p', `c-text ${p.style}`, time(p.at, p.show));
    case 'divider': return el('hr');
  }
}

let view: ViewName = 'expanded';
function draw(): void {
  const problem = $('#problem');
  try {
    const { value: answer, notes } = withNotes(() => parseCard(code.value));
    const looks = viewOf(answer, view);
    title.textContent = answer.title ?? example.title;
    card.replaceChildren(...(looks ? [part(looks)] : [el('p', 'c-text', answer.message ?? answer.summary ?? 'Nothing to show yet')]));
    problem.textContent = notes.map(({ line, text }) => `Line ${line}: ${text}`).join('\n');
  } catch (e) {
    problem.textContent = e instanceof Error ? e.message : String(e);
  }
}

const tabs = [...document.querySelectorAll<HTMLElement>('[data-example]')];
function show(name: string): void {
  example = EXAMPLES[name];
  state = structuredClone(example.state);
  yours = false;
  told.textContent = '';
  icon.replaceChildren(picture(example.icon));
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.example === name));
  code.value = example.draw(state);
  draw();
}
for (const tab of tabs) tab.addEventListener('click', () => show(tab.dataset.example!));
code.addEventListener('input', () => {
  yours = true;
  draw();
});
show('water');

const kits = [...document.querySelectorAll<HTMLElement>('[data-kit]')];
const pick = (name: string) => {
  for (const kit of kits) kit.setAttribute('aria-pressed', String(kit.dataset.kit === name));
  for (const words of document.querySelectorAll<HTMLElement>('[data-for]')) words.hidden = words.dataset.for !== name;
};
for (const kit of kits) kit.addEventListener('click', () => pick(kit.dataset.kit!));
pick('python');
