/**
 * bun site/build.ts: makes Leaf's website in site/dist. site/README.md says what's where.
 * bun site/build.ts --serve: the same, then shows it at http://localhost:4173/leaf/
 * --same-leaf keeps the Leaf it made last time (leaf/dist), which is most of the wait. --out <folder> puts it elsewhere.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { REPO, SITE } from '../src/consts/links';
import { iconList } from '../src/external/iconList';

import { icons, sheet } from './icons';

const HERE = import.meta.dir;
const ROOT = join(HERE, '..');
const to = process.argv.indexOf('--out');
const OUT = to > 0 ? process.argv[to + 1] : join(HERE, 'dist');
/** The folder it's in on github.io. Links are made from it, so the 404 page works at any address. */
const BASE = `${new URL(SITE).pathname}/`;
/** Where LeafDesk's downloads are. It has releases of its own, and GitHub's "latest" is always a Leaf, so site.yml says which. */
const DESK = `${REPO}/releases/${process.env.LEAFDESK_TAG ? `download/${process.env.LEAFDESK_TAG}` : 'latest/download'}`;

/** What's on the releases now (site.yml says). A button is only there once its file is. */
const OUT_NOW = `${process.env.ON_LEAF ?? ''},${process.env.ON_DESK ?? ''}`.split(',');
const out = (file: string) => OUT_NOW.includes(file);
/** The parts of a page between <!-- if:File --> and <!-- end --> stay when that file is out. */
const only = (html: string) => html.replace(/<!-- if:([\w.-]+) -->([\s\S]*?)<!-- end -->/g, (_, file: string, part: string) => (out(file) ? part : ''));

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
  { at: 'try', title: 'Try Leaf', about: 'Leaf, in your browser.', body: page('try') },
  { at: 'cardkit', title: 'CardKit', about: 'Make your own cards for Leaf.', body: only(page('cardkit')) },
  { at: 'download', title: 'Download', about: 'Leaf for Android, and LeafDesk for Windows and Linux.', body: only(page('download')) },
  { at: 'download/by-hand', title: 'Install Leaf by hand', about: 'Put Leaf on your phone with Shizuku or adb.', body: page('by-hand') },
  go('leaf', 'Leaf'),
  go('leafdesk', 'LeafDesk'),
  go('installer', 'Leaf Installer'),
  ...(out('Leaf-Runtime-Windows.exe') ? [go('runtime', 'Leaf Runtime')] : []),
  { at: 'privacy', title: 'Privacy', about: 'What Leaf keeps, and what it asks for.', body: `<main class="words">${words(readFileSync(join(ROOT, 'docs/PRIVACY.md'), 'utf8'))}</main>` },
  { at: '404', title: 'Nothing here', about: 'There’s no page here.', body: `<main class="words"><h1>Nothing here</h1><p>That page has moved, or never was. <a href="{{base}}">Go to the first page</a>.</p></main>` },
];

const icon = (name: string): string => {
  if (!icons.has(name)) throw new Error(`There's no icon called ${name}`);
  return `<svg class="icon" aria-hidden="true"><use href="${BASE}icons.svg#${name}"/></svg>`;
};

/** What CardKit is made of, for people and AI agents to fetch. Folders as in the repo, so the docs' links work. */
const CARD_FILES = [
  'LICENSE',
  'docs/MAKING_CARDS.md',
  'docs/EXTERNAL_CARDS.md',
  'docs/EXTERNAL_CARDS_CODE.md',
  'docs/CARD_PACKS.md',
  'tools/card-packs',
  'tools/card-kits',
  'tools/remote-cards',
  'tools/app-cards',
  'tools/check-cards.ts',
  // What the checker and the News example read.
  ...['address', 'format', 'iconList', 'phrases', 'xml'].map((name) => `src/external/${name}.ts`),
  'src/root/widgets/news/feed.ts',
];

/** cardkit/ai.md, the files beside it, and the same files as one zip. The zip is what's committed, so nothing stray gets in. */
function bringCardKit(): void {
  const at = join(OUT, 'cardkit');
  const tracked = Bun.spawnSync(['git', 'ls-files', '-z', '--', ...CARD_FILES], { cwd: ROOT }).stdout.toString().split('\0').filter(Boolean);
  for (const file of tracked) cpSync(join(ROOT, file), join(at, 'files', file));
  const pointer = 'cardkit/AGENTS.md:Making a Leaf card? Read ' + `${SITE}/cardkit/ai.md first. These are its files.\n`;
  const { exitCode } = Bun.spawnSync(['git', 'archive', '--format=zip', `--add-virtual-file=${pointer}`, '--prefix=cardkit/', '-o', resolve(at, 'cardkit.zip'), 'HEAD', '--', ...CARD_FILES], { cwd: ROOT, stderr: 'inherit' });
  if (exitCode !== 0) throw new Error('CardKit’s zip didn’t build');
  const values: Record<string, string> = { site: SITE, repo: REPO, icons: iconList.map((name) => `\`${name}\``).join(' ') };
  // ai.md makes a card on a server or in an app; pack.md makes a card pack. Leaf's own prompt points at the second.
  for (const page of ['ai.md', 'pack.md']) writeFileSync(join(at, page), readFileSync(join(HERE, 'cardkit', page), 'utf8').replace(/\{\{(\w+)\}\}/g, (_, name: string) => values[name]));
}

/** Leaf for the phone in the page (leaf/), made by Expo as LeafDesk's window is. It has a page of its own, as React writes its styles into it. */
function bringLeaf(): void {
  const made = join(HERE, 'leaf/dist');
  if (!process.argv.includes('--same-leaf') || !existsSync(made)) {
    const { exitCode } = Bun.spawnSync(['node', join(ROOT, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web', '--output-dir', made], { cwd: join(HERE, 'leaf'), stdout: 'ignore', stderr: 'inherit', env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' } });
    if (exitCode !== 0) throw new Error('Leaf didn’t build');
  }
  const folder = join(made, '_expo/static/js/web');
  const [script, ...others] = readdirSync(folder).filter((name) => name.endsWith('.js'));
  if (!script || others.length > 0) throw new Error('Expected one script from Expo');
  mkdirSync(join(OUT, 'phone'), { recursive: true });
  // Its name changes when it does, so a browser never keeps an old one.
  cpSync(join(folder, script), join(OUT, 'phone', script));
  writeFileSync(join(OUT, 'phone/index.html'), page('phone').replace('{{script}}', script));
}

export async function build(): Promise<void> {
  rmSync(OUT, { recursive: true, force: true });
  const layout = page('layout');
  for (const { at, title, about, body } of PAGES) {
    const values: Record<string, string> = { title: title === 'Leaf' ? 'Leaf, a calm home screen for Android' : `${title}${title.includes('Leaf') ? '' : ' | Leaf'}`, about, address: `${SITE}/${at && at !== '404' ? `${at}/` : ''}`, base: BASE, repo: REPO, desk: DESK, site: SITE, robots: at === '404' || body.includes('data-go') ? 'noindex' : 'index' };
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
  const scripts = await Bun.build({ entrypoints: ['site', 'turn', 'home', 'try', 'cardkit'].map((name) => join(HERE, 'scripts', `${name}.ts`)), outdir: OUT, target: 'browser', minify: true });
  if (!scripts.success) throw new AggregateError(scripts.logs, 'The scripts didn’t build');
  for (const clip of ['desk', 'deskApps']) for (const end of ['mp4', 'jpg']) bring(`assets/showcase/${clip}.${end}`, `media/${clip}.${end}`);
  bring('assets/showcase/wall.jpg', 'media/wall.jpg');
  bring('assets/icon.png', 'icon.png');
  bring('site/leaf-packages.asc', 'leaf-packages.asc');
  for (const weight of ['400Regular', '500Medium', '600SemiBold', '700Bold', '800ExtraBold']) bring(`node_modules/@expo-google-fonts/jost/${weight}/Jost_${weight}.ttf`, `fonts/jost-${weight.slice(0, 3)}.ttf`);
  bring('node_modules/@expo-google-fonts/jost/LICENSE_FONT', 'fonts/LICENCE.txt');
  bringCardKit();
  bringLeaf();
  // Its address, for things that ask.
  writeFileSync(join(OUT, 'sitemap.txt'), `${['', 'try/', 'cardkit/', 'download/', 'privacy/'].map((at) => `${SITE}/${at}`).join('\n')}\n`);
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
