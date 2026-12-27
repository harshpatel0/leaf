/**
 * Leaf's own clips and stills (assets/showcase: tiles, root, glance, pause), from the Leaf on the website.
 *
 *   bun site/build.ts
 *   node tools/demo-phone/leaf.js site/dist <output folder> [clip…]
 *
 * What's on the phone is in site/leaf/made/film.ts. Prints when things happen and where, for the `shots` in src/showcase/clips.ts.
 */
const fs = require('fs');
const { chromium } = require('playwright');

const { START, camera, ease, freeze, serve, settle } = require('./filming');

const [root, out, ...only] = process.argv.slice(2);
/** 1080 × 2400 once doubled and a bit. */
const SIZE = { width: 405, height: 900 };
const SCALE = 1080 / SIZE.width;

/** Runs in the page: a fingertip, and a plain keyboard with its bottom row on the phone's own bar. */
function props() {
  const style = document.createElement('style');
  style.textContent = `
    #finger { position: fixed; left: -19px; top: -19px; width: 38px; height: 38px; border-radius: 50%; background: #ffffff4d; border: 1.5px solid #ffffffb3; box-shadow: 0 2px 10px #0004; z-index: 9999; pointer-events: none; opacity: 0 }
    #keys { position: fixed; inset: auto 0 0 0; height: 211px; box-sizing: border-box; padding: 9px 4px 24px; background: #1b1f25; z-index: 9000; display: flex; flex-direction: column; gap: 7px; font: 500 18px Jost_500Medium, sans-serif; color: #eef1f5; transform: translateY(100%) }
    #keys div { flex: 1; display: flex; justify-content: center; gap: 5px }
    #keys b { flex: 0 1 35px; display: grid; place-items: center; border-radius: 7px; background: #343a44; font-weight: 500 }
    #keys b.wide { flex-basis: 52px; background: #262b33; font-size: 14px } #keys b.space { flex-basis: 190px } #keys b.go { background: #8fd3ff; color: #10212c }
    #keys b.down { background: #6b7686 }`;
  document.head.append(style);
  const finger = Object.assign(document.createElement('div'), { id: 'finger' });
  const keys = Object.assign(document.createElement('div'), { id: 'keys' });
  const key = (name, kind = '', says = name) => `<b class="${kind}" data-key="${name}">${says}</b>`;
  const icon = (d) => `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const row = (letters) => [...letters].map((one) => key(one)).join('');
  keys.innerHTML = `<div>${row('qwertyuiop')}</div><div>${row('asdfghjkl')}</div>
    <div>${key('shift', 'wide', icon('M12 4l8 9h-4v6H8v-6H4z'))}${row('zxcvbnm')}${key('back', 'wide', icon('M9 5h12v14H9l-6-7zM12 9l5 6M17 9l-5 6'))}</div>
    <div>${key('123', 'wide')}${key(',')}${key(' ', 'space', '')}${key('.')}${key('go', 'wide go', icon('M5 12h14M13 6l6 6-6 6'))}</div>`;
  document.body.append(keys, finger);
}

async function open(browser, url, clip) {
  const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: SCALE, hasTouch: true });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('page error:', String(e).slice(0, 300)));
  await page.clock.install({ time: START });
  // A touch says when it happened by the browser's clock, and Leaf works out how fast a swipe was from that.
  await page.addInitScript(() => Object.defineProperty(Event.prototype, 'timeStamp', { get: () => performance.now() }));
  await page.goto(`${url}/phone/?film=${clip}`);
  await settle(page);
  await page.evaluate(props);
  return page;
}

/** What a finger can do, on top of what a camera can. */
async function actor(page, name) {
  const film = camera(page, out, name);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const finger = (x, y, shown) => page.evaluate(([x, y, shown]) => Object.assign(document.getElementById('finger').style, { transform: `translate(${x}px, ${y}px) scale(${1.35 - 0.35 * shown})`, opacity: shown }), [x, y, shown]);
  const show = async (x, y, from, to, frames = 5) => {
    for (let i = 1; i <= frames; i++) {
      await finger(x, y, from + ((to - from) * i) / frames);
      await film.frame();
    }
  };
  const middle = async (target) => {
    const box = Array.isArray(target) ? { x: target[0], y: target[1], width: 0, height: 0 } : await target.boundingBox();
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const says = (what, x, y) => film.note(`${what} at ${(x / SIZE.width).toFixed(2)}, ${(y / SIZE.height).toFixed(2)}`);
  return {
    ...film,
    tap: async (target, what) => {
      const [x, y] = await middle(target);
      await show(x, y, 0, 1);
      // At once: a frame takes longer to film than it lasts, and would be taken for a hold.
      await touch('touchStart', x, y);
      await touch('touchEnd', x, y);
      says(what, x, y);
      await show(x, y, 1, 0);
    },
    drag: async (target, dx, dy, seconds, what) => {
      const [x, y] = await middle(target);
      await show(x, y, 0, 1);
      await touch('touchStart', x, y);
      says(what, x, y);
      const frames = Math.round(seconds * 30);
      for (let i = 1; i <= frames; i++) {
        const part = 1 - (1 - i / frames) ** 2;
        await touch('touchMove', x + dx * part, y + dy * part);
        await finger(x + dx * part, y + dy * part, 1);
        await film.frame();
      }
      await touch('touchEnd');
      await show(x + dx, y + dy, 1, 0);
    },
    /** A touch you don't see, for what a phone does with a button of its own. */
    press: async (x, y) => {
      await touch('touchStart', x, y);
      await touch('touchEnd', x, y);
    },
    /** The feed, as a flick would send it. */
    scroll: async (by, seconds) => {
      const feed = await page.evaluateHandle(() => [...document.querySelectorAll('div')].find((one) => one.scrollHeight > one.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(one).overflowY)));
      const from = await feed.evaluate((one) => one.scrollTop);
      const frames = Math.round(seconds * 30);
      for (let i = 1; i <= frames; i++) {
        await feed.evaluate((one, to) => void (one.scrollTop = to), from + by * ease(i / frames));
        await film.frame();
      }
    },
    keyboard: async (up) => {
      for (let i = 1; i <= 8; i++) {
        await page.evaluate((part) => void (document.getElementById('keys').style.transform = `translateY(${100 - 100 * part}%)`), ease(up ? i / 8 : 1 - i / 8));
        await film.frame();
      }
    },
    type: async (text) => {
      const press = (key, down) => page.evaluate(([key, down]) => document.querySelector(`#keys [data-key="${CSS.escape(key)}"]`)?.classList.toggle('down', down), [key, down]);
      for (const letter of text) {
        await press(letter.toLowerCase(), true);
        await page.keyboard.type(letter);
        await film.frame();
        await film.frame();
        await press(letter.toLowerCase(), false);
        await film.frame();
      }
    },
  };
}

/** Those words where you can see them: the pages beside this one are there too. */
async function seen(page, words) {
  for (const one of await page.getByText(words, { exact: true }).all()) {
    const box = await one.boundingBox();
    if (box && box.x >= 0 && box.x + box.width <= SIZE.width && box.y > 0 && box.y < SIZE.height) return one;
  }
  throw new Error(`Nothing on the screen says ${words}`);
}

const CLIPS = {
  tiles: async (f, page) => {
    const drawer = (name) => page.getByText(name, { exact: true }).first();
    await f.wait(0.7);
    await f.tap(drawer('Social'), 'opens');
    await f.wait(1.8);
    await f.tap(drawer('Social'), 'shuts');
    await f.wait(0.25);
    await f.tap(drawer('Watch & listen'), 'opens');
    await f.wait(1.4);
    await f.tap(drawer('Watch & listen'), 'shuts');
    await f.wait(1.1);
  },
  root: async (f, page) => {
    const tick = async (name) => {
      const box = await (await seen(page, name)).boundingBox();
      await f.tap([box.x - 22, box.y + box.height / 2], `ticks ${name}`);
    };
    await f.wait(0.6);
    await tick('Sourdough');
    await f.wait(0.45);
    await tick('Mangoes');
    await f.wait(0.75);
    f.note('scrolls');
    await f.scroll(-365, 1.1);
    await f.wait(1.8);
    f.note('back');
    await f.scroll(365, 1.1);
    await f.wait(0.9);
  },
  glance: async (f, page) => {
    await f.wait(0.6);
    await f.drag(page.getByText(/Tap to copy/).first(), 0, -75, 0.3, 'swipes');
    await f.wait(0.6);
    await f.tap(page.getByText('Dinner at 7?').first(), 'opens');
    await f.wait(0.5);
    await f.tap(page.getByText('Reply', { exact: true }).first(), 'replies');
    await f.keyboard(true);
    await f.type('Yes! Save me a seat');
    await f.wait(0.35);
    await page.keyboard.press('Enter');
    f.note('sent');
    await f.wait(0.55);
    await f.press(200, 260);
    await f.keyboard(false);
    f.note('home again');
    await f.wait(1.2);
  },
  pause: async (f, page) => {
    await f.wait(0.5);
    await f.tap(await seen(page, 'Instagram'), 'opens');
    await f.wait(4.5);
    await f.tap(page.getByText('Go home', { exact: true }).first(), 'goes home');
    await f.wait(1.3);
  },
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const { url, stop } = await serve(root);
  const browser = await chromium.launch();
  for (const [name, act] of Object.entries(CLIPS)) {
    if (only.length > 0 && !only.includes(name)) continue;
    const page = await open(browser, url, name);
    if (name === 'pause') await page.evaluate(() => window.leaf.drawer(0));
    if (name === 'root') await page.evaluate(() => window.leaf.page('root'));
    await settle(page);
    await freeze(page);
    const f = await actor(page, name);
    await act(f, page);
    f.save([{ name, size: '1080:2400', crf: 30 }]);
    await page.context().close();
  }
  await browser.close();
  stop();
})();
