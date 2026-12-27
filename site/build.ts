/**
 * bun site/build.ts: makes Leaf's website in site/dist. site/README.md says what's where.
 * bun site/build.ts --serve: the same, then shows it at http://localhost:4173/leaf/
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { REPO, SITE } from '../src/consts/links';

import { icons, sheet } from './icons';

const HERE = import.meta.dir;
const ROOT = join(HERE, '..');
const OUT = join(HERE, 'dist');
/** The folder it's in on github.io. Links are made from it, so the 404 page works at any address. */
const BASE = `${new URL(SITE).pathname}/`;

interface Page {
  /** Its folder, '' for the first page. */
  at: string;
  title: string;
  about: string;
  body: string;
}

const page = (name: string) => readFileSync(join(HERE, 'pages', `${name}.html`), 'utf8');

const words = (markdown: string): string =>
  Bun.markdown
    .html(markdown, { tables: true })
    .replaceAll('<table>', '<div class="wide"><table>')
    .replaceAll('</table>', '</table></div>');

/** A download that never changes its address. Links to one can go anywhere: in an app, a message or a QR code. */
const go = (what: string, name: string): Page => ({
  at: `download/${what}`,
  title: `Get ${name}`,
  about: `Download the newest ${name}.`,
  body: `<main class="words" data-go="${what}"><h1>Getting ${name}</h1><p id="going">Your download starts in a moment. If it doesn’t, <a href="{{base}}download/">pick it from the list</a>.</p></main>`,
});

const PAGES: Page[] = [
  { at: '', title: 'Leaf', about: 'A calm home screen for Android, and LeafDesk for your computer.', body: page('home') },
  { at: 'cardkit', title: 'CardKit', about: 'Make your own cards for Leaf.', body: page('cardkit') },
  { at: 'download', title: 'Download', about: 'Leaf for Android, and LeafDesk for Windows and Linux.', body: page('download') },
  { at: 'download/by-hand', title: 'Install Leaf by hand', about: 'Put Leaf on your phone with Shizuku or adb.', body: page('by-hand') },
  go('leaf', 'Leaf'),
  go('leafdesk', 'LeafDesk'),
  go('installer', 'Leaf Installer'),
  { at: 'privacy', title: 'Privacy', about: 'What Leaf keeps, and what it asks for.', body: `<main class="words">${words(readFileSync(join(ROOT, 'docs/PRIVACY.md'), 'utf8'))}</main>` },
  { at: '404', title: 'Nothing here', about: 'There’s no page here.', body: `<main class="words"><h1>Nothing here</h1><p>That page has moved, or never was. <a href="{{base}}">Go to the first page</a>.</p></main>` },
];

const icon = (name: string): string => {
  if (!icons.has(name)) throw new Error(`There's no icon called ${name}`);
  return `<svg class="icon" aria-hidden="true"><use href="${BASE}icons.svg#${name}"/></svg>`;
};

export async function build(): Promise<void> {
  rmSync(OUT, { recursive: true, force: true });
  const layout = page('layout');
  for (const { at, title, about, body } of PAGES) {
    const values: Record<string, string> = { title: title === 'Leaf' ? 'Leaf, a calm home screen for Android' : `${title}${title.includes('Leaf') ? '' : ' | Leaf'}`, about, address: `${SITE}/${at && at !== '404' ? `${at}/` : ''}`, base: BASE, repo: REPO, site: SITE, robots: at === '404' || body.includes('data-go') ? 'noindex' : 'index' };
    const html = layout.replace('{{body}}', () => body).replace(/\{\{icon:([\w-]+)\}\}/g, (_, name: string) => icon(name)).replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
      if (!(name in values)) throw new Error(`{{${name}}} in ${at || 'home'}`);
      return values[name];
    });
    // GitHub Pages shows this one for anything it can't find.
    const file = join(OUT, at === '404' ? '404.html' : join(at, 'index.html'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  }
  const bring = (from: string, to: string) => cpSync(join(ROOT, from), join(OUT, to));
  bring('site/style.css', 'style.css');
  writeFileSync(join(OUT, 'icons.svg'), sheet());
  const scripts = await Bun.build({ entrypoints: ['site', 'home', 'cardkit'].map((name) => join(HERE, 'scripts', `${name}.ts`)), outdir: OUT, target: 'browser', minify: true });
  if (!scripts.success) throw new AggregateError(scripts.logs, 'The scripts didn’t build');
  for (const clip of ['desk', 'deskApps']) for (const end of ['mp4', 'jpg']) bring(`assets/showcase/${clip}.${end}`, `media/${clip}.${end}`);
  bring('assets/showcase/wall.jpg', 'media/wall.jpg');
  bring('assets/icon.png', 'icon.png');
  bring('site/leaf-packages.asc', 'leaf-packages.asc');
  for (const weight of ['400Regular', '600SemiBold', '800ExtraBold']) bring(`node_modules/@expo-google-fonts/jost/${weight}/Jost_${weight}.ttf`, `fonts/jost-${weight.slice(0, 3)}.ttf`);
  bring('node_modules/@expo-google-fonts/jost/LICENSE_FONT', 'fonts/LICENCE.txt');
  // Its address, for things that ask.
  writeFileSync(join(OUT, 'sitemap.txt'), `${['', 'cardkit/', 'download/', 'privacy/'].map((at) => `${SITE}/${at}`).join('\n')}\n`);
}

if (import.meta.main) {
  await build();
  console.log(`Made ${OUT}`);
  if (process.argv.includes('--serve')) {
    Bun.serve({
      hostname: '127.0.0.1',
      port: 4173,
      async fetch(request) {
        const { pathname } = new URL(request.url);
        const at = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : null;
        const file = at === null ? null : Bun.file(join(OUT, at.endsWith('/') || at === '' ? `${at}index.html` : at));
        return file && (await file.exists()) ? new Response(file) : new Response(Bun.file(join(OUT, '404.html')), { status: 404 });
      },
    });
    console.log(`http://localhost:4173${BASE}`);
  }
}
