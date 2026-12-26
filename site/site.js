// Clips that play while you can see them, which version is newest, and the download for the device you're on.

const REPO = 'https://github.com/harshpatel0/leaf';
const LATEST = `${REPO}/releases/latest/download/`;

/** The device this is. `arm`: a Linux computer LeafDesk isn't built for. */
function device() {
  const agent = navigator.userAgent;
  // Android says it's Linux too, and an iPad that it's a Mac.
  if (/Android/i.test(agent)) return 'android';
  if (/iPhone|iPad|iPod/.test(agent) || (/Mac/.test(agent) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Windows/.test(agent)) return 'windows';
  if (/CrOS/.test(agent)) return 'other';
  if (/Linux/.test(agent)) return /aarch64|arm/i.test(`${agent} ${navigator.platform}`) ? 'arm' : 'linux';
  return /Mac/.test(agent) ? 'mac' : 'other';
}

/** What each short address leads to (download/leaf and so on). Anything that isn't here goes to the list, which says why. */
const GO = {
  leaf: { android: 'Leaf.apk' },
  // Linux has two kinds, and a browser can't tell which you'd want.
  leafdesk: { windows: 'LeafDesk-Windows.exe' },
  installer: { windows: 'Leaf-Installer-Windows.exe', linux: 'Leaf-Installer-Linux.AppImage' },
};

const CANNOT = {
  ios: 'Leaf is for Android, so there’s nothing here for an iPhone or iPad.',
  mac: 'There’s no LeafDesk for Mac yet. Leaf itself goes on your Android phone.',
  arm: 'There’s no LeafDesk for ARM computers with Linux yet. Leaf itself goes on your Android phone.',
};

const here = device();
const base = new URL('.', document.currentScript?.src ?? location.href).href;

const going = document.querySelector('[data-go]');
if (going) {
  const file = GO[going.dataset.go]?.[here];
  const list = `${base}download/${going.dataset.go === 'leafdesk' && here === 'linux' ? '#linux' : ''}`;
  location.replace(file ? LATEST + file : list);
}

// The one for this device comes first.
const list = document.querySelector('.downloads');
if (list) {
  const mine = document.getElementById(here);
  if (mine) {
    mine.classList.add('mine');
    list.querySelector('.card').before(mine);
  }
  const cannot = document.getElementById('cannot');
  if (CANNOT[here]) {
    cannot.textContent = CANNOT[here];
    cannot.hidden = false;
  }
}

const size = (bytes) => `${Math.round(bytes / 1e6)} MB`;

async function newest() {
  const answer = await fetch(`${REPO.replace('github.com', 'api.github.com/repos')}/releases/latest`, { headers: { accept: 'application/vnd.github+json' } });
  if (answer.status === 404) {
    // Nothing is out yet, so these would lead nowhere.
    for (const link of document.querySelectorAll('[data-file]')) {
      link.removeAttribute('href');
      link.setAttribute('aria-disabled', 'true');
    }
    const state = document.getElementById('state');
    if (state) state.textContent = 'The first release isn’t out yet. Come back soon.';
    return;
  }
  if (!answer.ok) return;
  const { tag_name: tag, assets } = await answer.json();
  for (const place of document.querySelectorAll('[data-version]')) place.textContent = `The newest is ${tag.replace(/^v/, '')}.`;
  for (const link of document.querySelectorAll('.buttons [data-file]')) {
    const file = assets.find((asset) => asset.name === link.dataset.file);
    if (file) link.append(Object.assign(document.createElement('span'), { className: 'size', textContent: size(file.size) }));
  }
}

// Without an answer the links still work, as GitHub sends them on to the latest.
if (document.querySelector('[data-file], [data-version]')) newest().catch(() => {});

const clips = document.querySelectorAll('video');
if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (const clip of clips) clip.controls = true;
} else {
  const seen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) if (isIntersecting) target.play().catch(() => {});
    else target.pause();
  }, { threshold: 0.35 });
  for (const clip of clips) seen.observe(clip);
}
