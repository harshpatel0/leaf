/**
 * Pictures and clips of LeafDesk for Leaf's tour, from its sample phone (desktop/ui/sample).
 *
 *   node tools/demo-phone/leafdesk.js <web export of desktop/> <folder of photos> <wallpaper.jpg> <output folder>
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

const [root, photoFolder, wallpaper, out] = process.argv.slice(2);
const SIZE = { width: 1440, height: 900 };
const FPS = 30;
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

async function open(browser) {
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 2 });
  page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 300)));
  await page.addInitScript((all) => void (globalThis.samplePhotos = all), photos);
  await page.clock.install({ time: START });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  // Fonts and pictures load in real time, the rest on the page's clock.
  for (let i = 0; i < 20; i++) {
    await page.clock.runFor(200);
    await new Promise((done) => setTimeout(done, 100));
  }
  await page.evaluate(pose);
  await page.evaluate(drawPointer);
  for (let i = 0; i < 20; i++) {
    await page.clock.runFor(200);
    await new Promise((done) => setTimeout(done, 100));
  }
  return page;
}

/** Films a page: each step is so many frames. `left` aims that far from a thing's left edge, not at its middle. */
async function film(page, name, act) {
  const frames = fs.mkdtempSync(path.join(out, 'frames-'));
  let n = 0;
  let at = { x: 820, y: 640 };
  const put = (p) => page.evaluate(({ x, y }) => void (document.getElementById('pointer').style.transform = `translate(${x - 3}px, ${y - 2}px)`), p);
  await put(at);
  const frame = async () => {
    await page.clock.runFor(Math.round(1000 / FPS));
    await page.screenshot({ path: path.join(frames, `${String(n++).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 94 });
  };
  const time = () => (n / FPS).toFixed(2);
  const film = {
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
    click: async () => {
      await page.mouse.down();
      await frame();
      await frame();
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
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, '%05d.jpg'), '-vf', 'scale=1600:-2:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-pix_fmt', 'yuv420p', '-g', '30', '-an', '-movflags', '+faststart', path.join(out, `${name}.mp4`)]);
  fs.rmSync(frames, { recursive: true });
  console.log(`${name}: ${time()}s, ${Math.round(fs.statSync(path.join(out, `${name}.mp4`)).size / 1024)} KB`);
}

server.listen(0, '127.0.0.1', async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await open(browser);
  await page.evaluate(() => (document.getElementById('pointer').style.opacity = 0));
  await page.screenshot({ path: path.join(out, 'leafdesk.png') });
  await page.evaluate(() => (document.getElementById('pointer').style.opacity = 1));
  if (!process.env.STILL) {
    await film(page, 'leafdesk', async (f) => {
      const reply = page.getByLabel('Reply to Mia');
      await f.wait(0.8);
      await f.to(reply);
      await f.click();
      await f.type('Yes please! ');
      await f.wait(0.2);
      await f.press('Enter');
      await f.note('sent');
      await f.wait(0.5);
      await f.type('And ice');
      await f.press('Enter');
      await f.note('sent again');
      await f.wait(1);
      await f.to(page.getByText('Pick up the cake'), 0.9, -22);
      await f.wait(0.2);
      await f.note('tick');
      await f.click();
      await f.wait(1);
      await f.to(page.getByText('Photos', { exact: true }).first(), 0.8);
      await f.click();
      await f.note('photos');
      await f.wait(1.8);
    });
  }
  await browser.close();
  server.close();
});
