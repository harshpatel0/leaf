/** On every page: the bar, clips that play while you can see them, the newest version, and the download for the device you're on. */

const REPO = 'https://github.com/harshpatel0/leaf';
const LATEST = `${REPO}/releases/latest/download/`;
const base = document.body.dataset.base!;
/** Where LeafDesk's downloads are (site/build.ts). */
const DESK = document.body.dataset.desk!;

type Device = 'android' | 'ios' | 'windows' | 'mac' | 'linux' | 'arm' | 'other';

/** The device this is. `arm`: a Linux computer LeafDesk isn't built for. */
function device(): Device {
  const agent = navigator.userAgent;
  // Android says it's Linux too, and an iPad that it's a Mac.
  if (/Android/i.test(agent)) return 'android';
  if (/iPhone|iPad|iPod/.test(agent) || (/Mac/.test(agent) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Windows/.test(agent)) return 'windows';
  if (/CrOS/.test(agent)) return 'other';
  if (/Linux/.test(agent)) return /aarch64|arm/i.test(`${agent} ${navigator.platform}`) ? 'arm' : 'linux';
  return /Mac/.test(agent) ? 'mac' : 'other';
}
const here = device();

/** What each short address leads to (download/leaf and so on). Anything that isn't here goes to the list: Leaf always does, as most phones block
 * the APK and the list says what to do instead. */
const GO: Record<string, Partial<Record<Device, string>>> = {
  leaf: {},
  // Linux has a few kinds, and a browser can't tell which you'd want.
  leafdesk: { windows: 'LeafDesk-Windows.exe' },
  installer: { android: 'Leaf-Installer-Android.apk', windows: 'Leaf-Installer-Windows.exe' },
  runtime: { windows: 'Leaf-Runtime-Windows.exe', mac: 'Leaf-Runtime-Mac.dmg' },
};
const going = document.querySelector<HTMLElement>('[data-go]');
if (going) {
  const file = GO[going.dataset.go!]?.[here];
  const part = { leaf: '#leaf', installer: '#installer', leafdesk: here === 'linux' || here === 'mac' ? `#${here}` : '#windows', runtime: '#runtime' }[going.dataset.go!] ?? '';
  location.replace(file ? (file.startsWith('LeafDesk') ? `${DESK}/${file}` : LATEST + file) : `${base}download/${part}`);
}

const CANNOT: Partial<Record<Device, string>> = {
  ios: 'Leaf is only for Android.',
  arm: 'There’s no LeafDesk or Leaf Installer for ARM computers on Linux yet.',
};
const list = document.querySelector('.downloads');
if (list) {
  // Leaf, then the LeafDesk for this computer.
  const leaf = document.getElementById('leaf')!;
  const mine = document.getElementById(here);
  if (mine) leaf.after(mine);
  for (const link of list.querySelectorAll(`[data-for="${here}"]`)) link.classList.add('main');
  const cannot = document.getElementById('cannot')!;
  // Until there's a release with them.
  const why = here === 'mac' && !document.querySelector('[data-for="mac"]') ? 'There’s no LeafDesk or Leaf Installer for Mac yet.' : CANNOT[here];
  cannot.textContent = why ?? '';
  cannot.hidden = !why;

  // One app at a time. Without this, they're all there.
  const apps = list.querySelectorAll<HTMLElement>('.tabs [data-app]');
  const show = (app: string) => {
    for (const tab of apps) tab.setAttribute('aria-pressed', String(tab.dataset.app === app));
    for (const part of list.querySelectorAll<HTMLElement>('section[data-app]')) part.hidden = part.dataset.app !== app;
  };
  /** The app an address asks for, by its chip or anything in its part: #runtime, #linux, #installer. */
  const asked = () => {
    const name = location.hash.slice(1);
    const at = name ? document.getElementById(name)?.closest<HTMLElement>('[data-app]')?.dataset.app : undefined;
    return at ?? ([...apps].some((tab) => tab.dataset.app === name) ? name : 'leaf');
  };
  for (const tab of apps) {
    tab.addEventListener('click', () => {
      history.replaceState(null, '', `#${tab.dataset.app}`);
      show(tab.dataset.app!);
    });
  }
  show(asked());
  apps[0].parentElement!.hidden = false;
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  addEventListener('hashchange', () => show(asked()));
}

for (const code of document.querySelectorAll<HTMLElement>('[data-copy]')) {
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Copy' });
  button.addEventListener('click', async () => {
    await navigator.clipboard.writeText(code.textContent!.trim());
    button.textContent = 'Copied';
    setTimeout(() => (button.textContent = 'Copy'), 1500);
  });
  code.after(button);
}

interface Out {
  tag_name: string;
  assets: { name: string; size: number }[];
}

const ask = (which: string) => fetch(`${REPO.replace('github.com', 'api.github.com/repos')}/releases/${which}`, { headers: { accept: 'application/vnd.github+json' } });

/** Adds how big each download is, for the ones on this release. */
function sizes({ assets }: Out): void {
  for (const link of document.querySelectorAll<HTMLElement>('.buttons [data-file]')) {
    const file = assets.find((asset) => asset.name === link.dataset.file);
    if (file && !link.querySelector('.size')) link.append(Object.assign(document.createElement('span'), { className: 'size', textContent: file.size < 1e6 ? `${Math.ceil(file.size / 1e3)} KB` : `${Math.round(file.size / 1e6)} MB` }));
  }
}

async function newest(): Promise<void> {
  const answer = await ask('latest');
  if (answer.status === 404) {
    // Nothing is out yet, so these would lead nowhere.
    for (const link of document.querySelectorAll('[data-file]')) {
      link.removeAttribute('href');
      link.setAttribute('aria-disabled', 'true');
    }
    const state = document.getElementById('state');
    if (state) Object.assign(state, { hidden: false, textContent: 'Not out yet. Come back soon.' });
    return;
  }
  if (!answer.ok) return;
  const latest = (await answer.json()) as Out;
  for (const place of document.querySelectorAll('[data-version]')) place.textContent = `Version ${latest.tag_name.replace(/^v/, '')}`;
  sizes(latest);
  // LeafDesk's are on a release of its own.
  const tag = DESK.split('/').pop()!;
  if (tag !== 'download' && tag !== latest.tag_name && document.querySelector('.buttons [data-file^="LeafDesk"]')) {
    const its = await ask(`tags/${tag}`);
    if (its.ok) sizes((await its.json()) as Out);
  }
}
// Without an answer the links still work, as GitHub sends them on to the latest.
if (document.querySelector('[data-file], [data-version]')) newest().catch(() => {});

const along = document.querySelector<HTMLElement>('.along')!;
const moved = () => {
  const far = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
  if (!CSS.supports('animation-timeline: scroll()')) along.style.setProperty('--along', String(far));
  along.parentElement!.classList.toggle('done', far > 0.995);
};
addEventListener('scroll', moved, { passive: true });
addEventListener('resize', moved);
moved();

const clips = document.querySelectorAll('video');
if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (const clip of clips) clip.controls = true;
} else {
  const seen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) (target as HTMLVideoElement).play().catch(() => {});
      else (target as HTMLVideoElement).pause();
    }
  }, { threshold: 0.35 });
  for (const clip of clips) seen.observe(clip);
}
