import type { NewVersion } from '../../ui/link/host';

import type { Host, Phone } from './host';

/** A made-up phone, for working on this in a browser: `samplePhone` in its console plays the phone's part. */
const PHONE: Phone = { serial: 'S1', hardware: 'S1', name: 'Pixel (sample)', wireless: false, state: 'ready', leaf: null };
const now = { phones: [] as Phone[], fail: null as string | null, pace: 40, offline: false, opened: 0, update: null as NewVersion | null };

export const sample: Host = {
  newest: () => (now.offline ? Promise.reject('Couldn’t reach GitHub to get Leaf. Check this computer’s internet') : Promise.resolve({ version: '2.0.0', size: 61_000_000 })),
  phones: () => Promise.resolve(now.phones.map((phone) => ({ ...phone }))),
  code: () => Promise.resolve('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h2v2H0zM3 3h1v1H3z"/></svg>'),
  scanned: () => new Promise(() => {}),
  pair: () => Promise.reject(new Error('That didn’t pair')),
  async install(serial, progress) {
    for (const copying of [false, true])
      for (let step = 0; step <= 50; step++) {
        progress({ copying, part: step / 50 });
        await new Promise((done) => setTimeout(done, now.pace));
      }
    await new Promise((done) => setTimeout(done, now.pace * 25));
    if (now.fail) throw now.fail;
    for (const phone of now.phones) if (phone.serial === serial) phone.leaf = { version: '2.0.0' };
  },
  open: () => Promise.resolve(void now.opened++),
  updateChoices: () => Promise.resolve({ on: true, from: null }),
  lookForUpdate: () => new Promise((done) => setTimeout(() => done(now.update), 1000)),
  async update(percent) {
    for (let step = 0; step <= 100; step++) {
      percent(step);
      await new Promise((done) => setTimeout(done, now.pace));
    }
    throw 'The update couldn’t be installed. Try again, or get it from Leaf’s website';
  },
};

Object.assign(globalThis, { samplePhone: { now, plug: (change: Partial<Phone> = {}) => void now.phones.push({ ...PHONE, ...change }), clear: () => void (now.phones = []) } });
