/** Access keys: Leaf's half (src/external/seal.ts) against each kit that has the other half. */
import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';

import { parseCard } from '../../src/external/format';
import { card, Cards, makeKey, notForYou, text } from '../card-kits/leafcards';
import { everything } from './cards/everything';
import { checkCards, has, HERE, inView, python, pythonServer } from './helpers';

// expo-crypto only runs on a phone. This is the same standard AES-GCM, laid out the same way: nonce, then the text, then the tag.
mock.module('expo-crypto', () => ({
  AESEncryptionKey: {
    import: async (secret: string, encoding: 'base64') => {
      const bytes = Buffer.from(secret, encoding);
      expect(bytes).toHaveLength(32);
      return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    },
  },
  AESSealedData: { fromCombined: (bytes: Uint8Array) => bytes },
  aesEncryptAsync: async (plain: Uint8Array<ArrayBuffer>, key: CryptoKey, { nonce, additionalData }: any) => {
    const iv = crypto.getRandomValues(new Uint8Array(nonce.length));
    const inside = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, plain);
    return { combined: async () => new Uint8Array(Buffer.concat([iv, new Uint8Array(inside)])) };
  },
  aesDecryptAsync: async (bytes: Uint8Array<ArrayBuffer>, key: CryptoKey, { additionalData }: any) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData }, key, bytes.slice(12))),
}));
const { seal } = await import('../../src/external/seal');

const sam = makeKey('sam');
const QUESTION = { version: 3, ask: 'render', settings: { many: ['b'] }, state: null };
const words = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: everything({ keys: [sam] }).fetch });
afterAll(() => server.stop(true));

for (const [name, here, start] of [
  ['TypeScript', true, async () => `http://127.0.0.1:${server.port}`],
  ['Python', has.python && has.cryptography, () => pythonServer((port) => [`${HERE}/cards/everything.py`, String(port), sam])],
] as const) {
  describe.skipIf(!here)(`the ${name} kit`, () => {
    let address: string;
    beforeAll(async () => void (address = await start()));

    type Sealed = Awaited<ReturnType<typeof seal>>;
    const send = (to: string, sealed: Sealed, keyId = sealed.keyId) => fetch(`${address}/${to}`, { method: 'POST', body: new Uint8Array(sealed.body), headers: { 'Leaf-Key': keyId } });
    const status = async (to: string, sealed: Sealed, keyId?: string) => (await send(to, sealed, keyId)).status;
    const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer());

    test('says nothing without a key', async () => {
      for (const to of ['', 'all', 'all/data', 'all/page', 'zzz']) expect((await fetch(`${address}/${to}`, { method: 'POST', body: JSON.stringify(QUESTION) })).status).toBe(401);
    });

    test('answers with one, sealed', async () => {
      const sealed = await seal(sam, 'all', QUESTION);
      const response = await send('all', sealed);
      expect(response.status).toBe(200);
      const answer = await bytesOf(response);
      expect(words(answer)).not.toContain('<card');
      expect(inView(parseCard(words(await sealed.open(answer))), 'collapsed').text).toBe('none b');
    });

    test('refuses a question that’s played back, moved, or old', async () => {
      const once = await seal(sam, 'all', QUESTION);
      expect(await status('all', once)).toBe(200);
      expect(await status('all', once)).toBe(409);
      expect(await status('all', await seal(sam, 'all/data', QUESTION))).toBe(409);
      const real = Date.now;
      Date.now = () => real() - 6 * 60_000;
      const old = await seal(sam, 'all', QUESTION).finally(() => (Date.now = real));
      expect(await status('all', old)).toBe(409);
    });

    test('refuses one that’s been changed, or made with another key', async () => {
      const changed = await seal(sam, 'all', QUESTION);
      changed.body[20] ^= 1;
      expect(await status('all', changed)).toBe(401);
      expect(await status('all', await seal(makeKey('sam'), 'all', QUESTION))).toBe(401);
      expect(await status('all', await seal(makeKey('nobody'), 'all', QUESTION))).toBe(401);
      expect(await status('all', await seal(sam, 'all', QUESTION), 'kim')).toBe(401);
      expect((await fetch(`${address}/all`, { method: 'POST', body: 'x', headers: { 'Leaf-Key': 'sam' } })).status).toBe(401);
    });

    test('an answer only opens for its own question', async () => {
      const [first, second] = [await seal(sam, 'all', QUESTION), await seal(sam, 'all', QUESTION)];
      const answer = await bytesOf(await send('all', first));
      await expect(second.open(answer)).rejects.toThrow();
      await expect(first.open(first.body)).rejects.toThrow();
      expect(words(await first.open(answer))).toContain('<card');
    });

    test('passes the checker with the key, and not without', async () => {
      expect((await checkCards(address, sam)).out).toContain('All good.');
      expect((await checkCards(address)).out).toContain('needs an access key');
    });
  });
}

test('each person can have their own cards, and pictures', async () => {
  const kim = makeKey('kim');
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
  const cards = new Cards('x', { keys: [sam, kim], picture: (src, person) => (src === '/a.png' && person === 'sam' ? PNG : null) }).card('safe', { title: 'Safe' }, ({ person }) => {
    if (person !== 'sam') throw notForYou();
    return card({}, text(`For ${person}`));
  });
  const ask = async (key: string, to: string, question: object) => {
    const sealed = await seal(key, to, question);
    const response = await cards.fetch(new Request(`http://x/${to}`, { method: 'POST', body: new Uint8Array(sealed.body), headers: { 'Leaf-Key': sealed.keyId } }));
    return response.ok ? sealed.open(new Uint8Array(await response.arrayBuffer())) : response.status;
  };
  expect(words((await ask(sam, 'safe', QUESTION)) as Uint8Array)).toContain('For sam');
  expect(await ask(kim, 'safe', QUESTION)).toBe(403);
  expect(await ask(sam, '', { ask: 'picture', src: '/a.png' })).toEqual(PNG);
  expect(await ask(kim, '', { ask: 'picture', src: '/a.png' })).toBe(404);
});

test.skipIf(!has.python)('a key made in Python is the same kind', async () => {
  const { out } = await python(['-m', 'leafcards', 'sam']);
  expect(out).toMatch(/leaf1_sam_[A-Za-z0-9_-]{43}/);
});
