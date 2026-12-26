/**
 * Pictures and clips of LeafDesk, for Leaf's tour and its own, from its sample phone (desktop/ui/sample).
 *
 *   node tools/demo-phone/leafdesk.js <web export of desktop/> <folder of photos> <wallpaper.jpg> <output folder> [clip…]
 *
 * `leafdesk` is the one in the phone's tour (assets/showcase/desk), and those named `desk…` are for Leaf's own settings, beside it.
 * The rest are LeafDesk's own (desktop/ui/tour/clips); the settings have smaller copies of some (1280 across).
 *
 * The folder also has `faces/`: `mia.jpg`, `messages.png` and `mail.png`, for the notifications.
 *
 * Needs playwright and ffmpeg. The page's clock is stepped a frame at a time, so a slow computer still gives a smooth clip.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const [root, photoFolder, wallpaper, out, ...only] = process.argv.slice(2);
const SIZE = { width: 1440, height: 900 };
const FPS = 30;
/** How long the end takes to become the start again. */
const FADE = 0.5;
const START = new Date('2026-12-27T10:12:00');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png' };
const server = http.createServer((ask, answer) => {
  let file = path.join(root, path.normalize(decodeURIComponent(ask.url.split('?')[0])));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(root, 'index.html');
  answer.setHeader('content-type', types[path.extname(file)] ?? 'application/octet-stream');
  fs.createReadStream(file).pipe(answer);
});

const base64 = (file) => fs.readFileSync(file).toString('base64');
const files = fs.readdirSync(photoFolder).filter((f) => f.endsWith('.jpg')).sort();
const photos = { wallpaper: base64(wallpaper) };
for (let i = 0; i < 30; i++) photos[`p${i}`] = base64(path.join(photoFolder, files[(i * 7) % files.length]));
for (const face of fs.readdirSync(path.join(photoFolder, 'faces'))) photos[path.parse(face).name] = base64(path.join(photoFolder, 'faces', face));

// For the clip of one being offered.
photos.shot = base64(path.join(__dirname, '../../assets/showcase/tiles.jpg'));

/** Runs in the page: a phone someone lives with. */
function pose() {
  const now = Date.now();
  const minute = 60_000;
  const phone = globalThis.samplePhone;
  const old = (type) => phone.cards.get(`sample_${type}`);
  const card = (type, data, more) => ({ id: `sample_${type}`, type, title: type, summary: '', by: 'data', collapsed: false, updatedAt: now - 4 * minute, data, ...more });
  phone.pose({
    name: 'Pixel 10',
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
      { id: 'sms:1', source: 'codes', title: '482 913', code: '482 913', text: 'MyBank', card: null },
      { id: 'wx:uv', source: 'weather', title: 'UV 11 today in Perth', text: 'Sunscreen and a hat', card: 'sample_weather' },
    ],
    notifications: [
      { key: 'chat', app: 'Messages', title: 'Mia', icon: 'file:///messages.png', picture: 'file:///mia.jpg', text: 'Shall I bring the esky?', time: now - 2 * minute, canReply: true, actions: [{ index: 1, title: 'Mark as read' }], messages: [{ sender: 'Mia', text: 'Still on for Rotto?', time: now - 6 * minute }, { sender: null, text: 'Yep, 11 o’clock ferry', time: now - 5 * minute }, { sender: 'Mia', text: 'Shall I bring the esky?', time: now - 2 * minute }] },
      { key: 'mail', app: 'Gmail', title: 'Your ferry booking', icon: 'file:///mail.png', text: 'Rottnest Island, today at 11:00', time: now - 50 * minute, canReply: false, actions: [] },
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

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** Fonts and pictures load in real time, the rest on the page's clock. */
async function settle(page) {
  for (let i = 0; i < 20; i++) {
    await page.clock.runFor(200);
    await new Promise((done) => setTimeout(done, 100));
  }
}

async function open(browser) {
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 300)));
  await page.addInitScript((all) => void (globalThis.samplePhotos = all), photos);
  // Not the card that recommends the tour.
  await page.addInitScript(() => localStorage.setItem('leafdesk', JSON.stringify({ state: { toured: true }, version: 2 })));
  await page.clock.install({ time: START });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await settle(page);
  await page.evaluate(pose);
  await page.evaluate(drawPointer);
  await settle(page);
  return page;
}

/** Films a page: each step is so many frames. `left` aims that far from a thing's left edge, not at its middle. */
async function film(page, name, act) {
  const frames = fs.mkdtempSync(path.join(out, 'frames-'));
  let n = 0;
  let at = { x: 820, y: 640 };
  const put = (p) => page.evaluate(({ x, y }) => void (document.getElementById('pointer').style.transform = `translate(${x - 3}px, ${y - 2}px)`), p);
  await put(at);
  let each = async () => {};
  const frame = async () => {
    await each();
    await page.clock.runFor(Math.round(1000 / FPS));
    await page.screenshot({ path: path.join(frames, `${String(n++).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 94 });
  };
  const time = () => (n / FPS).toFixed(2);
  const film = {
    /** Before every frame. */
    each: (what) => void (each = what),
    note: (what) => console.log(`${name} ${time()}s ${what}`),
    wait: async (seconds) => {
      for (let i = 0; i < seconds * FPS; i++) await frame();
    },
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
      console.log(`${name} ${time()}s at ${(end.x / SIZE.width).toFixed(3)}, ${(end.y / SIZE.height).toFixed(3)}`);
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
  };
  await act(film);
  const length = n / FPS;
  const encode = ['-c:v', 'libx264', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-g', '30', '-an', '-movflags', '+faststart', path.join(out, `${name}.mp4`)];
  const all = ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, '%05d.jpg')];
  if (name === 'leafdesk') execFileSync('ffmpeg', [...all, '-vf', 'scale=1600:-2:flags=lanczos', '-crf', '25', ...encode]);
  else {
    // Ends on the picture it starts with, so it loops without a jump.
    const [wide, crf] = name.startsWith('desk') ? [1280, '30'] : [1920, '29'];
    const first = ['-loop', '1', '-framerate', String(FPS), '-t', String(FADE), '-i', path.join(frames, '00000.jpg')];
    execFileSync('ffmpeg', [...all, ...first, '-filter_complex', `[0][1]xfade=duration=${FADE}:offset=${(length - FADE).toFixed(3)},scale=${wide}:-2:flags=lanczos`, '-crf', crf, ...encode]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(frames, '00000.jpg'), '-vf', `scale=${wide}:-2:flags=lanczos`, '-q:v', '4', path.join(out, `${name}.jpg`)]);
  }
  fs.rmSync(frames, { recursive: true });
  console.log(`${name}: ${time()}s, ${Math.round(fs.statSync(path.join(out, `${name}.mp4`)).size / 1024)} KB`);
}

/** Phone view, in its own window over the first: the phone in it plays `clip`, as the real one would. */
async function openPhone(page, clip) {
  const folder = fs.mkdtempSync(path.join(out, 'phone-'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', clip, '-vf', `fps=${FPS}`, '-q:v', '3', path.join(folder, '%05d.jpg')]);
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
    while (words.nextNode()) if (words.currentNode.data === 'Pixel (sample)') words.currentNode.data = 'Pixel 10';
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
    await f.wait(1.8);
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
    // Where the recording was tapped, when it was.
    await f.to(await phone.at(0.17, 0.54), 0.7);
    await f.wait(1.5);
    await f.to(await phone.at(0.17, 0.22), 0.6);
    await f.wait(0.3);
    await f.to(await phone.at(0.24, 0.59), 0.4);
    await f.wait(1.6);
    await f.to(await phone.at(0.24, 0.37), 0.5);
    await f.wait(0.9);
    phone.end();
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
      { id: 'sms:1', source: 'codes', title: '482 913', code: '482 913', text: 'MyBank', card: null },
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

server.listen(0, '127.0.0.1', async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, act] of Object.entries(CLIPS)) {
    if (only.length > 0 && !only.includes(name)) continue;
    const page = await open(browser);
    if (name === 'leafdesk') {
      await page.evaluate(() => (document.getElementById('pointer').style.opacity = 0));
      await page.screenshot({ path: path.join(out, 'leafdesk.png') });
      await page.evaluate(() => (document.getElementById('pointer').style.opacity = 1));
    }
    if (name === 'deskDirect') {
      await page.evaluate(() => globalThis.samplePhone.wifi(false));
      await settle(page);
    }
    await film(page, name, (f) => act(f, page));
    await page.close();
  }
  await browser.close();
  server.close();
});
