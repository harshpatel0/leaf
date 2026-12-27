/**
 * Pictures and clips of LeafDesk, for Leaf's tour and its own, from its sample phone (desktop/ui/sample).
 *
 *   cd desktop && node ../node_modules/expo/bin/cli export --platform web --output-dir <web export>
 *   node tools/demo-phone/leafdesk.js <web export> <folder of photos> <wallpaper.jpg> <output folder> [clip…]
 *
 * `COPIES` says what each one is saved as: LeafDesk's own are for desktop/ui/tour/clips, and those named `desk…` for
 * assets/showcase. `phone` and `deskScreenshot` have Leaf's `tiles` in them, so put that in assets/showcase first (leaf.js).
 *
 * The folder has 30 photos, used in order of their names, and `faces/mia.jpg`. The apps' icons are assets/app-icons.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const { FPS, START, base64, camera, drawIcons, ease, ffmpeg, freeze, serve, settle } = require('./filming');

const [root, photoFolder, wallpaper, out, ...only] = process.argv.slice(2);
const VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, '../../desktop/src-tauri/tauri.conf.json'), 'utf8')).version;
const SIZE = { width: 1440, height: 900 };

/** What to save of each. The biggest is no bigger than it's filmed. */
const TOUR = { size: '1920:1200', crf: 29 };
const SMALL = { size: '1280:800', crf: 30 };
const COPIES = {
  leafdesk: [{ name: 'desk', size: '1600:1000', still: '1080:676', crf: 25 }],
  assistant: [{ name: 'assistant', ...TOUR }],
  ...Object.fromEntries(['Apps', 'Cards', 'Messages', 'Phone', 'Photos'].map((name) => [name.toLowerCase(), [{ name: name.toLowerCase(), ...TOUR }, { name: `desk${name}`, ...SMALL }]])),
  ...Object.fromEntries(['deskDirect', 'deskFiles', 'deskScreenshot'].map((name) => [name, [{ name, ...SMALL }]])),
};

const files = fs.readdirSync(photoFolder).filter((f) => f.endsWith('.jpg')).sort();
const photos = { wallpaper: base64(wallpaper), mia: base64(path.join(photoFolder, 'faces/mia.jpg')) };
files.slice(0, 30).forEach((file, i) => (photos[`p${i}`] = base64(path.join(photoFolder, file))));

// For the clip of one being offered.
photos.shot = base64(path.join(__dirname, '../../assets/showcase/tiles.jpg'));

/** The computer LeafDesk's windows are on, in the clip of several: no system's in particular. */
const COMPUTER = `<!doctype html><style>
  body { margin: 0; height: 100vh; overflow: hidden; background: #234; font: 14px 'Inter', 'Noto Sans', sans-serif; color: #fff; user-select: none }
  #wall { position: absolute; inset: 0; background-size: cover; background-position: center }
  #bar { position: absolute; inset: auto 0 0 0; height: 46px; background: #0d1a24b8; backdrop-filter: blur(24px); display: flex; align-items: center; justify-content: flex-end; gap: 6px; padding-right: 20px; z-index: 50 }
  #leaf { width: 36px; height: 36px; border-radius: 8px; display: grid; place-items: center }
  #leaf.on { background: #ffffff24 }
  #leaf i { width: 9px; height: 9px; border-radius: 2.5px; background: #fff; box-shadow: 0 0 0 0 #fff }
  #leaf span { display: grid; grid-template-columns: 9px 9px; gap: 3px }
  #time { margin-left: 10px; text-align: right; font-size: 12.5px; line-height: 17px }
  iframe { position: absolute; border: 0; border-radius: 12px; opacity: 0; box-shadow: 0 0 0 1px #ffffff26, 0 24px 70px #0009 }
</style><div id="wall"></div><div id="bar"><div id="leaf"><span><i></i><i></i><i></i><i></i></span></div><div id="time">10:12<br>27/12/2026</div></div>
<script>document.getElementById('wall').style.backgroundImage = 'url(data:image/jpeg;base64,' + samplePhotos.wallpaper + ')'</script>`;

/** Those whose names are more than a capital. */
const NAMES = { transtrack: 'TransTrack', ubereats: 'Uber Eats', whatsapp: 'WhatsApp', youtube: 'YouTube' };
/** Those on the phone: a name, and its icon. */
const APPS = fs.readdirSync(path.join(__dirname, '../../assets/app-icons')).map((file) => path.parse(file).name)
  .map((name) => ({ app: `made.up.${name}`, name: NAMES[name] ?? name[0].toUpperCase() + name.slice(1), icon: `file:///app-${name}.png` }));
const PINNED = ['phone', 'messages', 'photos', 'spotify', 'whatsapp', 'maps', 'youtube', 'camera'].map((name) => `made.up.${name}`);

/** Runs in the page: a phone someone lives with. */
function pose({ apps, pinned: pinnedApps }) {
  const now = Date.now();
  const minute = 60_000;
  const phone = globalThis.samplePhone;
  const old = (type) => phone.cards.get(`sample_${type}`);
  const card = (type, data, more) => ({ id: `sample_${type}`, type, title: type, summary: '', by: 'data', collapsed: false, updatedAt: now - 4 * minute, data, ...more });
  phone.pose({
    name: 'My phone',
    apps: { apps, tucked: [], drawers: [], pinned: pinnedApps },
    cards: [
      card('todo', { lists: [{ id: 'l1', name: '', items: [{ id: 'a', text: 'Book the ferry', done: true }, { id: 'b', text: 'Pick up the cake', done: false }, { id: 'c', text: 'Water the plants', done: false }, { id: 'd', text: 'Call Nan', done: false }] }], list: 0 }),
      { ...old('weather'), updatedAt: now - 4 * minute },
      card('notes', { pages: [{ id: 'p1', text: '# Rottnest\n- Snorkels\n- **Sunscreen**\n- Bikes from the jetty, 10:30' }], page: 0 }),
      card('worldtime', {}),
      card('countdown', { events: [{ id: 'e1', name: 'New Year', date: '2027-01-01' }, { id: 'e2', name: 'Albany', date: '2027-01-16' }] }),
      card('timer', { durationMs: 10 * minute, endsAt: now + 6.2 * minute }),
    ].reverse(),
    pinned: ['sample_countdown', 'sample_timer', 'sample_weather'],
    glance: [
      { id: 'sms:1', source: 'codes', title: '482 913', code: '482 913', text: 'Bank', card: null },
      { id: 'wx:uv', source: 'weather', title: 'UV 11 today in Perth', text: 'Sunscreen and a hat', card: 'sample_weather' },
    ],
    notifications: [
      { key: 'chat', app: 'Messages', title: 'Mia', icon: 'file:///app-messages.png', picture: 'file:///mia.jpg', text: 'Shall I bring the esky?', time: now - 2 * minute, canReply: true, actions: [{ index: 1, title: 'Mark as read' }], messages: [{ sender: 'Mia', text: 'Still on for Rotto?', time: now - 6 * minute }, { sender: null, text: 'Yep, 11 o’clock ferry', time: now - 5 * minute }, { sender: 'Mia', text: 'Shall I bring the esky?', time: now - 2 * minute }] },
      { key: 'mail', app: 'Gmail', title: 'Your ferry booking', icon: 'file:///app-gmail.png', text: 'Rottnest Island, today at 11:00', time: now - 50 * minute, canReply: false, actions: [] },
    ],
  });
  phone.wear({ surfaceStyle: 'glass', theme: 'dark', accent: '#8FD3FF' });
}

/** An arrow, since a headless browser draws none. */
function drawPointer() {
  const pointer = document.createElement('div');
  pointer.id = 'pointer';
  pointer.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;filter:drop-shadow(0 2px 3px #0008)';
  pointer.innerHTML = '<svg width="26" height="30" viewBox="0 0 26 30"><path d="M3 2v21l5.6-5 3.7 8.6 4-1.8-3.7-8.4h7.6z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  document.body.append(pointer);
}

/** Runs in an app's own window: what the phone would send of it. All made up, and laid out by how wide the window is. */
function drawApp(name) {
  const box = document.createElement('div');
  box.id = 'app';
  document.querySelector('canvas').parentElement.append(box);
  const photo = (id) => `data:image/jpeg;base64,${globalThis.samplePhotos[id]}`;
  const base = 'position:absolute;inset:0;overflow:hidden;container-type:inline-size;font-family:Roboto,"Noto Sans",sans-serif;box-sizing:border-box;';
  if (name === 'Messages') {
    box.style.cssText = `${base}background:#111418;color:#e3e6eb;display:flex;flex-direction:column`;
    const said = (mine, text) => `<div class="b" style="align-self:${mine ? 'flex-end' : 'flex-start'};background:${mine ? '#a8c7fa' : '#282c33'};color:${mine ? '#0b2a57' : '#e3e6eb'}">${text}</div>`;
    box.innerHTML = `<style>#app .b{max-width:76%;padding:10px 15px;border-radius:21px;font-size:15px;line-height:21px}</style>
      <div style="display:flex;align-items:center;gap:12px;padding:14px 18px;font-size:18px"><img src="${photo('mia')}" style="width:38px;height:38px;border-radius:50%">Mia</div>
      <div id="chat" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:7px;padding:0 14px 12px">
        ${said(true, 'Home yet?')}${said(false, 'Just got in. That was a big one')}${said(false, 'Still on for Rotto?')}${said(true, 'Yep, 11 o’clock ferry')}${said(false, 'Look what I found from last time')}
        <img src="${photo('p2')}" style="width:62%;aspect-ratio:4/3;object-fit:cover;border-radius:21px">${said(false, 'Shall I bring the esky?')}</div>
      <div style="display:flex;align-items:center;gap:10px;padding:8px 14px 16px"><div id="write" style="flex:1;background:#282c33;border-radius:24px;padding:12px 18px;font-size:15px;line-height:20px;color:#a9afb8">Text message</div>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="#a8c7fa"><path d="M3 20.5v-6.8L12 12 3 10.3V3.5L22 12z"/></svg></div>`;
  }
  if (name === 'Photos') {
    box.style.cssText = `${base}background:#101316;color:#e6e8ea`;
    const grid = (from, count) => `<div class="g">${Array.from({ length: count }, (_, i) => `<img src="${photo(`p${from + i}`)}">`).join('')}</div>`;
    box.innerHTML = `<style>#app .g{display:grid;gap:3px;grid-template-columns:repeat(3,1fr)}#app img{width:100%;aspect-ratio:1;object-fit:cover;display:block}#app h4{margin:0;padding:18px 16px 10px;font-weight:500;font-size:15px}
      @container (min-width:470px){#app .g{grid-template-columns:repeat(4,1fr)}} @container (min-width:560px){#app .g{grid-template-columns:repeat(5,1fr)}}</style>
      <h4>Today</h4>${grid(0, 6)}<h4>Yesterday</h4>${grid(6, 9)}<h4>Sunday</h4>${grid(15, 15)}`;
  }
  if (name === 'Spotify') {
    box.style.cssText = `${base}background:linear-gradient(#2f6277,#11202a 72%);color:#fff;display:flex;flex-direction:column;justify-content:center;gap:20px;padding:24px`;
    const icon = (path, size, more = '') => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="#fff" ${more}><path d="${path}"/></svg>`;
    box.innerHTML = `<img src="${photo('p5')}" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;box-shadow:0 12px 40px #0007">
      <div><div style="font-size:23px;font-weight:700">Harbour Lights</div><div style="opacity:.7;font-size:16px;margin-top:4px">The Jetty</div></div>
      <div><div style="height:4px;border-radius:2px;background:#ffffff40"><div id="gone" style="height:100%;border-radius:2px;background:#fff"></div></div>
        <div style="display:flex;justify-content:space-between;font-size:12px;opacity:.7;margin-top:8px"><span id="now"></span><span>3:30</span></div></div>
      <div style="display:flex;align-items:center;justify-content:center;gap:34px">${icon('M6 5h2.5v14H6zM19 5v14L9 12z', 30)}
        <div id="play" style="width:62px;height:62px;border-radius:50%;background:#fff;display:grid;place-items:center"><svg width="26" height="26" viewBox="0 0 24 24" fill="#11202a"><path d="M6 4h4.5v16H6zM13.5 4H18v16h-4.5z"/></svg></div>${icon('M15.5 5H18v14h-2.5zM5 5v14l10-7z', 30)}</div>`;
    // Told how far it is, as time in a frame of the page runs faster than in the page itself.
    globalThis.play = (seconds) => {
      const at = 71 + seconds;
      document.getElementById('gone').style.width = `${(at / 210) * 100}%`;
      document.getElementById('now').textContent = `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, '0')}`;
    };
    globalThis.play(0);
  }
}

/** Runs in the page: opened before, so it doesn't offer the tour or say what's new. */
const used = (seenVersion) => localStorage.setItem('leafdesk', JSON.stringify({ state: { toured: true, seenVersion }, version: 2 }));

async function open(browser, url) {
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 300)));
  await page.addInitScript((all) => void (globalThis.samplePhotos = all), photos);
  await page.addInitScript(used, VERSION);
  await page.clock.install({ time: START });
  await page.goto(url);
  await settle(page);
  await page.evaluate(pose, { apps: APPS, pinned: PINNED });
  await page.evaluate(drawPointer);
  await settle(page);
  return page;
}

/** A computer with nothing open but LeafDesk's icon by the clock, and the windows that will be, unseen. */
async function openComputer(browser, url) {
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 300)));
  await page.addInitScript((all) => void (globalThis.samplePhotos = all), photos);
  await page.addInitScript(used, VERSION);
  await page.clock.install({ time: START });
  await page.goto(`${url}/computer`);
  await page.evaluate(drawPointer);
  const windows = {};
  const add = async (id, query, { x, y, width, height }) => {
    await page.evaluate(([id, query, css]) => {
      const view = document.createElement('iframe');
      view.id = id;
      view.src = `/?${query}`;
      view.style.cssText = css;
      document.body.append(view);
    }, [id, query, `left:${x}px;top:${y}px;width:${width}px;height:${height}px;pointer-events:none`]);
    windows[id] = await (await page.$(`#${id}`)).contentFrame();
    await windows[id].waitForLoadState();
  };
  await add('tray', 'apps', { x: 972, y: 182, width: 456, height: 660 });
  await add('Messages', 'screen&alone=Messages', { x: 32, y: 40, width: 380, height: 772 });
  await add('Photos', 'screen&alone=Photos', { x: 440, y: 40, width: 380, height: 772 });
  await add('Spotify', 'screen&alone=Spotify', { x: 1028, y: 40, width: 380, height: 772 });
  await settle(page);
  await windows.tray.evaluate(pose, { apps: APPS, pinned: PINNED });
  await windows.tray.evaluate(() => {
    const { samplePhone } = globalThis;
    samplePhone.pose({ name: 'My phone', cards: [...samplePhone.cards.values()], pinned: [], notifications: [], glance: [] });
    // It asks for them each time it comes up.
    samplePhone.show(false);
    setTimeout(() => samplePhone.show(true), 100);
  });
  for (const name of ['Messages', 'Photos', 'Spotify']) {
    await windows[name].evaluate(() => {
      const head = new DataView(new ArrayBuffer(13));
      head.setUint8(1, 0x80);
      head.setUint32(5, 760);
      head.setUint32(9, 1400);
      globalThis.samplePhone.screen.piece(head.buffer);
    });
  }
  await settle(page);
  for (const name of ['Messages', 'Photos', 'Spotify']) await windows[name].evaluate(drawApp, name);
  await settle(page);
  return { page, windows };
}

/** Films a page, with a pointer. `left` aims that far from a thing's left edge, not at its middle. */
async function film(page, name, act) {
  const shot = camera(page, out, name);
  const { frame } = shot;
  let at = { x: 820, y: 640 };
  const put = (p) => page.evaluate(({ x, y }) => void (document.getElementById('pointer').style.transform = `translate(${x - 3}px, ${y - 2}px)`), p);
  await put(at);
  await act({
    ...shot,
    to: async (target, seconds = 0.8, left = null) => {
      const box = await target.boundingBox();
      const end = { x: left === null ? box.x + box.width / 2 : box.x + left, y: box.y + box.height / 2 };
      const start = at;
      const steps = Math.round(seconds * FPS);
      for (let i = 1; i <= steps; i++) {
        const t = ease(i / steps);
        at = { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };
        await page.mouse.move(at.x, at.y);
        await put(at);
        await frame();
      }
      shot.note(`at ${(end.x / SIZE.width).toFixed(3)}, ${(end.y / SIZE.height).toFixed(3)}`);
    },
    /** At once: a frame takes longer to film than it lasts, and a gesture on a card would take that for a hold. */
    click: async () => {
      await page.mouse.down();
      await page.mouse.up();
      await frame();
    },
    type: async (text) => {
      for (const letter of text) {
        await page.keyboard.type(letter);
        await frame();
        if (letter === ' ') await frame();
      }
    },
    press: (key) => page.keyboard.press(key),
    at: () => at,
  });
  shot.save(COPIES[name]);
}

/** Phone view, in its own window over the first: the phone in it plays `clip`, as the real one would. */
async function openPhone(page, clip) {
  const folder = fs.mkdtempSync(path.join(out, 'phone-'));
  ffmpeg('-i', clip, '-vf', `fps=${FPS}`, '-q:v', '3', path.join(folder, '%05d.jpg'));
  const pictures = fs.readdirSync(folder).sort().map((name) => path.join(folder, name));
  await page.evaluate(() => {
    const view = document.createElement('iframe');
    view.id = 'phone';
    view.src = '/?screen';
    view.style.cssText = 'position:fixed;left:950px;top:34px;width:382px;height:836px;border:0;border-radius:14px;z-index:9999;opacity:0;scale:0.96;box-shadow:0 0 0 1px #ffffff30, 0 30px 90px #000c';
    document.body.append(view);
  });
  const view = await (await page.$('#phone')).contentFrame();
  await view.waitForLoadState();
  await settle(page);
  await view.evaluate(() => {
    const head = new DataView(new ArrayBuffer(13));
    head.setUint8(1, 0x80);
    head.setUint32(5, 1080);
    head.setUint32(9, 2400);
    globalThis.samplePhone.screen.piece(head.buffer);
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) if (words.currentNode.data === 'Pixel (sample)') words.currentNode.data = 'My phone';
  });
  const draw = async (n) => {
    const data = base64(pictures[Math.min(n, pictures.length - 1)]);
    await view.evaluate(async (jpeg) => {
      const picture = new Image();
      picture.src = `data:image/jpeg;base64,${jpeg}`;
      await picture.decode();
      const canvas = document.querySelector('canvas');
      if (canvas.width !== 1080) Object.assign(canvas, { width: 1080, height: 2400 });
      canvas.getContext('2d').drawImage(picture, 0, 0);
    }, data);
  };
  await draw(0);
  await settle(page);
  return {
    draw,
    show: (part) => page.evaluate((to) => {
      const { style } = document.getElementById('phone');
      style.opacity = to;
      style.scale = 0.96 + 0.04 * to;
    }, part),
    /** Where something on the phone is (0 to 1 across and down), for the pointer. */
    at: async (x, y) => {
      const outer = await (await page.$('#phone')).boundingBox();
      const inner = await view.evaluate(() => {
        const { x, y, width, height } = document.querySelector('canvas').getBoundingClientRect();
        return { x, y, width, height };
      });
      return { boundingBox: async () => ({ x: outer.x + inner.x + inner.width * x, y: outer.y + inner.y + inner.height * y, width: 0, height: 0 }) };
    },
    end: () => fs.rmSync(folder, { recursive: true }),
  };
}

const CLIPS = {
  leafdesk: async (f, page) => {
    await f.wait(0.8);
    await f.to(page.getByLabel('Reply to Mia'));
    await f.click();
    await f.type('Yes please! ');
    await f.wait(0.2);
    await f.press('Enter');
    f.note('sent');
    await f.wait(0.5);
    await f.type('And ice');
    await f.press('Enter');
    f.note('sent again');
    await f.wait(1);
    await f.to(page.getByText('Pick up the cake'), 0.9, -22);
    await f.wait(0.2);
    f.note('tick');
    await f.click();
    await f.wait(1);
    await f.to(page.getByText('Photos', { exact: true }).first(), 0.8);
    await f.click();
    f.note('photos');
    await f.wait(2);
  },
  cards: async (f, page) => {
    await f.wait(0.8);
    await f.to(page.getByText('Pick up the cake'), 0.9, -22);
    await f.click();
    f.note('ticked');
    await f.wait(0.5);
    await f.to(page.getByText('Water the plants'), 0.4, -22);
    await f.click();
    f.note('ticked');
    await f.wait(0.6);
    await f.to(page.getByPlaceholder(/add/i).first(), 0.6);
    await f.click();
    await f.type('Sunscreen');
    await f.press('Enter');
    f.note('added');
    await f.wait(1.8);
  },
  messages: async (f, page) => {
    await f.wait(0.8);
    await f.to(page.getByLabel('Reply to Mia'));
    await f.click();
    await f.type('Yes please! ');
    await f.wait(0.2);
    await f.press('Enter');
    f.note('sent');
    await f.wait(0.6);
    await f.type('And ice');
    await f.press('Enter');
    f.note('sent again');
    await f.wait(1.9);
  },
  photos: async (f, page) => {
    await f.wait(0.6);
    await f.to(page.getByText('Photos', { exact: true }).first(), 0.8);
    await f.click();
    f.note('photos');
    await f.wait(1);
    await f.to(page.getByLabel(/^Photo, /).nth(2), 0.8);
    await f.wait(0.2);
    await f.click();
    f.note('open');
    await f.wait(0.9);
    await f.to(page.getByLabel(/^Copy/).last(), 0.8);
    await f.click();
    f.note('copied');
    await f.wait(2.4);
  },
  phone: async (f, page) => {
    // Set up already, so it opens without asking.
    await page.evaluate(() => void globalThis.samplePhone.screen.phones.push(globalThis.samplePhone.ready));
    const phone = await openPhone(page, path.join(__dirname, '../../assets/showcase/tiles.mp4'));
    let n = 0;
    f.each(async () => {
      if (n > 0) await phone.draw(n++);
    });
    await f.wait(0.6);
    await f.to(page.getByLabel('Phone view').first(), 0.8);
    await f.click();
    await f.wait(0.3);
    for (let i = 1; i <= 8; i++) {
      await phone.show(ease(i / 8));
      await f.wait(1 / FPS);
    }
    f.note('open');
    n = 1;
    // Where the recording was tapped, when it was (leaf.js says).
    await f.to(await phone.at(0.23, 0.47), 0.7);
    await f.wait(1.7);
    await f.to(await phone.at(0.23, 0.25), 0.5);
    await f.wait(0.15);
    await f.to(await phone.at(0.38, 0.53), 0.5);
    await f.wait(1.2);
    await f.to(await phone.at(0.38, 0.31), 0.5);
    await f.wait(1.2);
    phone.end();
  },
  apps: async (f, page, windows) => {
    const fade = async (id, to, seconds) => {
      const steps = Math.round(seconds * FPS);
      for (let i = 1; i <= steps; i++) {
        await page.evaluate(([id, part]) => {
          const { style } = document.getElementById(id);
          style.opacity = part;
          style.scale = 0.95 + 0.05 * part;
          style.pointerEvents = part === 1 ? 'auto' : 'none';
        }, [id, ease(to ? i / steps : 1 - i / steps)]);
        await f.wait(1 / FPS);
      }
    };
    let shown = 0;
    const playing = () => windows.Spotify.evaluate((seconds) => globalThis.play(seconds), shown++ / FPS);
    f.each(playing);
    const leaf = page.locator('#leaf');
    const lit = (on) => page.evaluate((on) => void document.getElementById('leaf').classList.toggle('on', on), on);
    await f.wait(0.5);
    for (const [i, name] of ['Messages', 'Photos', 'Spotify'].entries()) {
      await f.to(leaf, i === 0 ? 0.7 : 0.55);
      await lit(true);
      await fade('tray', true, 0.2);
      f.note('small Leaf');
      await f.wait(i === 0 ? 0.5 : 0.1);
      await f.to(windows.tray.getByLabel(name, { exact: true }).first(), 0.6);
      await f.wait(0.1);
      await lit(false);
      await fade('tray', false, 0.13);
      await fade(name, true, 0.27);
      f.note(`${name} open`);
      await f.wait(0.25);
    }
    await f.wait(0.3);
    await f.to(windows.Messages.locator('#write'), 0.7);
    await windows.Messages.evaluate(() => Object.assign(document.getElementById('write'), { textContent: '' }).style.color = '#e3e6eb');
    for (const letter of 'Yes please!') {
      await windows.Messages.evaluate((letter) => void (document.getElementById('write').textContent += letter), letter);
      await f.wait(1.5 / FPS);
    }
    await f.wait(0.2);
    await windows.Messages.evaluate(() => {
      const mine = document.createElement('div');
      mine.className = 'b';
      mine.textContent = 'Yes please!';
      mine.style.cssText = 'align-self:flex-end;background:#a8c7fa;color:#0b2a57';
      document.getElementById('chat').append(mine);
      Object.assign(document.getElementById('write'), { textContent: 'Text message' }).style.color = '#a9afb8';
    });
    f.note('sent');
    await f.wait(0.6);
    // Wider, by its edge: the app makes use of the room.
    const [from, to] = [380, 566];
    const edge = (width) => ({ boundingBox: async () => ({ x: 440 + width, y: 470, width: 0, height: 0 }) });
    await f.to(edge(from), 0.7);
    f.note('widening');
    f.each(async () => {
      await playing();
      const { x } = f.at();
      await page.evaluate((width) => void (document.getElementById('Photos').style.width = `${width}px`), Math.max(from, x - 440));
    });
    await f.to(edge(to), 1);
    f.each(playing);
    f.note('wide');
    await f.wait(2);
  },
  deskDirect: async (f, page) => {
    await f.wait(0.6);
    await f.to(page.getByText('Photos', { exact: true }).first(), 0.8);
    await f.click();
    f.note('opening');
    await f.wait(2.4);
    f.note('on');
    await f.wait(1.2);
    await f.to(page.getByText('Home', { exact: true }).first(), 0.7);
    await f.click();
    f.note('closing');
    await f.wait(2.2);
  },
  deskFiles: async (f, page) => {
    await f.wait(0.5);
    await f.to(page.getByText('Files', { exact: true }).first(), 0.7);
    await f.click();
    f.note('files');
    await f.wait(0.6);
    await f.to(page.getByText('Downloads', { exact: true }).first(), 0.7);
    await f.click();
    f.note('folder');
    await f.wait(0.6);
    await f.to(page.getByText('Ferry tickets.pdf', { exact: true }).first(), 0.7);
    await f.click();
    await f.wait(0.3);
    await f.press('Control+c');
    f.note('copied');
    await f.wait(2.6);
  },
  deskScreenshot: async (f, page) => {
    await f.wait(0.8);
    await page.evaluate(() => globalThis.samplePhone.glance([
      { id: 'desk:shot', source: 'desk', title: 'New screenshot', text: 'Ready to copy', card: null, photo: 'shot' },
      { id: 'sms:1', source: 'codes', title: '482 913', code: '482 913', text: 'Bank', card: null },
    ]));
    await f.wait(1.2);
    f.note('offered');
    await f.to(page.getByText('New screenshot'), 0.8);
    await f.click();
    f.note('opened');
    await f.wait(1.4);
    await f.to(page.getByLabel('Copy the picture').first(), 0.6);
    await f.click();
    f.note('copied');
    await f.wait(2);
  },
  assistant: async (f, page) => {
    await f.wait(0.6);
    await f.press('Control+k');
    f.note('open');
    await f.wait(0.7);
    await f.type('what’s the weather');
    await f.wait(2);
    f.note('answered');
    for (let i = 0; i < 18; i++) await f.press('Backspace');
    await f.wait(0.3);
    await f.type('add milk to my list');
    await f.press('Enter');
    await f.wait(1);
    await f.to(page.getByText('Add it', { exact: true }), 0.5);
    await f.click();
    await page.evaluate(() => {
      const [list] = globalThis.samplePhone.cards.get('sample_todo').data.lists;
      globalThis.samplePhone.put('sample_todo', { lists: [{ ...list, items: [...list.items, { id: 'milk', text: 'Milk', done: false }] }] });
    });
    f.note('added');
    await f.wait(1.6);
  },
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { url, stop } = await serve(root, { '/computer': COMPUTER });
  const browser = await chromium.launch();
  for (const [name, icon] of Object.entries(await drawIcons(browser))) photos[`app-${name}`] = icon;
  for (const [name, act] of Object.entries(CLIPS)) {
    if (only.length > 0 && !only.includes(name)) continue;
    const { page, windows } = name === 'apps' ? await openComputer(browser, url) : { page: await open(browser, url) };
    if (name === 'deskDirect') {
      await page.evaluate(() => globalThis.samplePhone.wifi(false));
      await settle(page);
    }
    await freeze(page);
    await film(page, name, (f) => act(f, page, windows));
    await page.close();
  }
  await browser.close();
  stop();
})();
