import type { Host, Phone } from './host';

/** A made-up phone, for working on this in a browser: `samplePhone` in its console plays the phone's part. */
const PHONE: Phone = { serial: 'S1', hardware: 'S1', name: 'Pixel (sample)', wireless: false, state: 'ready', leaf: null };
const now = { phones: [] as Phone[], fail: null as string | null, pace: 40, opened: 0 };

export const sample: Host = {
  bundled: () => Promise.resolve({ version: '2.0.0' }),
  phones: () => Promise.resolve(now.phones.map((phone) => ({ ...phone }))),
  code: () => Promise.resolve('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h2v2H0zM3 3h1v1H3z"/></svg>'),
  scanned: () => new Promise(() => {}),
  pair: () => Promise.reject(new Error('That didn’t pair')),
  async install(serial, sent) {
    for (let part = 0; part <= 1; part += 0.02) {
      sent(part);
      await new Promise((done) => setTimeout(done, now.pace));
    }
    await new Promise((done) => setTimeout(done, now.pace * 25));
    if (now.fail) throw now.fail;
    for (const phone of now.phones) if (phone.serial === serial) phone.leaf = { version: '2.0.0' };
  },
  open: () => Promise.resolve(void now.opened++),
};

Object.assign(globalThis, { samplePhone: { now, plug: (change: Partial<Phone> = {}) => void now.phones.push({ ...PHONE, ...change }), clear: () => void (now.phones = []) } });
