/**
 * What leaf.js and leafdesk.js share. The page's clock is stepped a frame at a time, so a slow computer still gives a smooth
 * clip. Needs playwright and ffmpeg.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const FPS = 30;
/** How long the end takes to become the start again. */
const FADE = 0.5;
const START = new Date('2026-12-27T10:12:00');
const ICONS = path.join(__dirname, '../../assets/app-icons');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.css': 'text/css' };

const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const base64 = (file) => fs.readFileSync(file).toString('base64');
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);

/** Shows a folder, with `pages` (address to HTML) over it. Gives its address and how to stop it. */
const serve = (root, pages = {}) => new Promise((done) => {
  const server = http.createServer((ask, answer) => {
    const asked = decodeURIComponent(ask.url.split('?')[0]);
    if (pages[asked]) return answer.setHeader('content-type', 'text/html').end(pages[asked]);
    let file = path.join(root, path.normalize(asked));
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(fs.existsSync(path.join(file, 'index.html')) ? file : root, 'index.html');
    answer.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    fs.createReadStream(file).pipe(answer);
  }).listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${server.address().port}`, stop: () => server.close() }));
});

/** The made-up apps' icons as PNGs (base64), by name. */
async function drawIcons(browser) {
  const page = await browser.newPage();
  const icons = {};
  for (const file of fs.readdirSync(ICONS)) {
    icons[path.parse(file).name] = await page.evaluate(async (svg) => {
      const picture = new Image();
      picture.src = `data:image/svg+xml;base64,${svg}`;
      await picture.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: 192, height: 192 });
      canvas.getContext('2d').drawImage(picture, 0, 0, 192, 192);
      return canvas.toDataURL('image/png').split(',')[1];
    }, base64(path.join(ICONS, file)));
  }
  await page.close();
  return icons;
}

/** Fonts and pictures load in real time, the rest on the page's clock. */
async function settle(page) {
  for (let i = 0; i < 20; i++) {
    await page.clock.runFor(200);
    await new Promise((done) => setTimeout(done, 100));
  }
}

/** From here on, time only passes a frame at a time. */
const freeze = async (page) => page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

/** CSS moves by the browser's clock, not the page's, so it's taken along by hand. */
const step = (ms) => {
  for (const one of document.getAnimations()) {
    const { endTime } = one.effect.getComputedTiming();
    if (one.playState === 'running') one.pause();
    if (one.playState !== 'paused') continue;
    const at = Number(one.currentTime ?? 0) + ms;
    if (at >= Number(endTime)) one.finish();
    else one.currentTime = at;
  }
};

/** A film being made. `each` runs before every frame. */
function camera(page, out, name) {
  const folder = fs.mkdtempSync(path.join(out, 'frames-'));
  let n = 0;
  let each = async () => {};
  const ms = 1000 / FPS;
  const time = () => (n / FPS).toFixed(2);
  const frame = async () => {
    await each();
    // Whole milliseconds, which add up to the right time.
    await page.clock.runFor(Math.round((n + 1) * ms) - Math.round(n * ms));
    await Promise.all(page.frames().map((one) => one.evaluate(step, ms)));
    await page.screenshot({ path: path.join(folder, `${String(n++).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 95 });
  };
  return {
    frame,
    time,
    each: (what) => void (each = what),
    note: (what) => console.log(`${name} ${time()}s ${what}`),
    wait: async (seconds) => {
      for (let i = 0; i < Math.round(seconds * FPS); i++) await frame();
    },
    /** Ends on the picture it starts with, so it loops without a jump. Each of `copies` is { name, size, crf, still }: a still is its size, or true. */
    save: (copies) => {
      const frames = ['-framerate', String(FPS), '-i', path.join(folder, '%05d.jpg')];
      const still = path.join(folder, '00000.jpg');
      const first = ['-loop', '1', '-framerate', String(FPS), '-t', String(FADE), '-i', still];
      for (const { name: to, size, crf, still: stillSize } of copies) {
        const file = path.join(out, to);
        ffmpeg(...frames, ...first, '-filter_complex', `[0][1]xfade=duration=${FADE}:offset=${(n / FPS - FADE).toFixed(3)},scale=${size}:flags=lanczos`, '-crf', String(crf), '-c:v', 'libx264', '-preset', 'slow', '-threads', '2', '-pix_fmt', 'yuv420p', '-g', '30', '-an', '-movflags', '+faststart', `${file}.mp4`);
        ffmpeg('-i', still, '-vf', `scale=${stillSize ?? size}:flags=lanczos`, '-q:v', '3', `${file}.jpg`);
        console.log(`${to}: ${time()}s, ${Math.round(fs.statSync(`${file}.mp4`).size / 1024)} KB`);
      }
      fs.rmSync(folder, { recursive: true });
    },
  };
}

module.exports = { FPS, START, base64, camera, drawIcons, ease, ffmpeg, freeze, serve, settle };
