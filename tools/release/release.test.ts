import { afterAll, describe, expect, test } from 'bun:test';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO } from '../../src/consts/links';
import { isNewer, readRelease } from '../../src/updates/release';

import { newest } from './published';
import { ABOUT_DESK, ABOUT_INSTALLER, ABOUT_LEAF, ABOUT_RUNTIME, checkTag, FILES, isSigned, type Manifest, manifests, notes, ROOT, tagIn, tagOf, updaterKey, versions, TOGETHER } from './release';
import { numberOf, same } from './reuse';

const { versionCode } = require('../../plugins/withVersionCode');

const packed = (lines: string[]) => Buffer.from(lines.join('\n') + '\n').toString('base64');

/** Signs as Tauri does, with a key made for the test. */
function signer() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const id = Buffer.from('leaftest');
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return {
    pubkey: packed(['untrusted comment: minisign public key', Buffer.concat([Buffer.from('Ed'), id, raw]).toString('base64')]),
    sign(bytes: Uint8Array) {
      const comment = 'timestamp:1\tfile:LeafDesk.exe';
      const mine = sign(null, createHash('blake2b512').update(bytes).digest(), privateKey);
      const whole = sign(null, Buffer.concat([mine, Buffer.from(comment)]), privateKey);
      return packed(['untrusted comment: signature', Buffer.concat([Buffer.from('ED'), id, mine]).toString('base64'), `trusted comment: ${comment}`, whole.toString('base64')]);
    },
  };
}

const folders: string[] = [];
afterAll(() => folders.forEach((folder) => rmSync(folder, { recursive: true })));

// A Mac's .dmg is only downloaded: it updates from its .app.tar.gz.
const SIGNED: string[] = Object.values(FILES).filter((name) => name !== FILES.licences && name !== FILES.leaf && !name.endsWith('.dmg')).concat(FILES.leaf);

/** The files of a finished release. */
function finished(key: ReturnType<typeof signer>) {
  const folder = mkdtempSync(join(tmpdir(), 'leaf-release-'));
  folders.push(folder);
  for (const name of Object.values(FILES)) {
    writeFileSync(join(folder, name), `this is ${name}`);
    if (SIGNED.includes(name as never)) writeFileSync(join(folder, `${name}.sig`), key.sign(Buffer.from(`this is ${name}`)));
  }
  writeFileSync(join(folder, ABOUT_LEAF), JSON.stringify({ minAndroid: 24 }));
  return folder;
}

describe('versions', () => {
  test('every place that says one agrees', () => {
    const { leaf, desk } = versions();
    expect(leaf).toMatch(/^\d+\.\d+\.\d+$/);
    expect(desk).toMatch(/^\d+\.\d+\.\d+$/);
    // LeafDesk may have moved on since the Leaf release it came with.
    expect(checkTag(`v${leaf}`, { leaf, desk: TOGETHER[`v${leaf}`] ?? desk })).toBe('leaf');
    expect(checkTag('leafdesk-v0.3.2', { leaf, desk: '0.3.2' })).toBe('desk');
    // It comes with Leaf, so it has no release of its own.
    expect(() => checkTag('leafdesk-v0.3.1', { leaf: '2.1.0', desk: '0.3.1' })).toThrow('v2.1.0');
    expect(() => checkTag('v2.1.0', { leaf: '2.1.0', desk: '0.3.2' })).toThrow('0.3.1');
    for (const wrong of ['v0.0.1', 'leafdesk-v0.0.1', `v${desk}`, `leafdesk-v${leaf}`, `desk-v${desk}`, `leafdesk-${desk}`, 'v', '']) expect(() => checkTag(wrong, { leaf, desk })).toThrow();
  });

  test('Android’s number goes up with every version', () => {
    const codes = ['1.9.2', '2.0.0', '2.0.1', '2.0.99', '2.1.0', '3.0.0', '10.0.0'].map(versionCode);
    expect(codes).toEqual([...codes].sort((a, b) => a - b));
    expect(new Set(codes).size).toBe(codes.length);
    expect(versionCode('2.0.1')).toBe(20001);
    for (const wrong of ['2.0', '2.0.100', '2.0.0-beta', '', undefined]) expect(() => versionCode(wrong)).toThrow();
  });

  test('which is newer', () => {
    expect(isNewer('2.0.1', '2.0.0')).toBe(true);
    expect(isNewer('2.0.10', '2.0.9')).toBe(true);
    expect(isNewer('2.0.0', '2.0.0')).toBe(false);
    expect(isNewer('1.9.9', '2.0.0')).toBe(false);
  });
});

describe('the Linux packages’ key', () => {
  test('is the one LeafDesk looks for', () => {
    const armoured = readFileSync(join(ROOT, 'site/leaf-packages.asc'), 'utf8');
    expect(armoured).not.toContain('PRIVATE');
    const bytes = Buffer.from(armoured.split('\n\n')[1].split('\n=')[0], 'base64');
    // Its first part is the key, as 0x99, two bytes of length, and then what the fingerprint is made from.
    expect(bytes[0]).toBe(0x99);
    const fingerprint = createHash('sha1').update(bytes.subarray(0, 3 + bytes.readUInt16BE(1))).digest('hex');
    const looksFor = /PACKAGES_KEY: &str = "([0-9a-f]{8})"/.exec(readFileSync(join(ROOT, 'desktop/updates/src/lib.rs'), 'utf8'))?.[1];
    expect(fingerprint).toEndWith(looksFor!);
  });
});

describe('leaf.json', () => {
  const good = { version: '2.0.1', minAndroid: 24, size: 90_000_000, url: `${REPO}/releases/download/v2.0.1/Leaf.apk` };

  test('is read', () => expect(readRelease({ ...good, more: 1 })).toEqual(good));

  test('is turned down when it isn’t right, or points elsewhere', () => {
    for (const wrong of [
      null,
      'text',
      {},
      { ...good, version: '2.0.1-beta' },
      { ...good, version: 2 },
      { ...good, minAndroid: undefined },
      { ...good, minAndroid: '24' },
      { ...good, size: 0 },
      { ...good, size: 1.5 },
      { ...good, size: 1e12 },
      { ...good, url: 'https://example.com/Leaf.apk' },
      { ...good, url: `${REPO}-other/releases/download/v2.0.1/Leaf.apk` },
      { ...good, url: `${REPO}/releases/download/../../../../else/Leaf.apk` },
      { ...good, url: `${REPO}/releases/download/v2.0.1/LeafDesk-Windows.exe` },
    ])
      expect(readRelease(wrong)).toBeNull();
  });
});

describe('a finished release', () => {
  const key = signer();
  const now = { leaf: '2.0.1', desk: '0.3.1' };

  test('tells each app where to get its own', () => {
    const folder = finished(key);
    const [leaf, desk] = [manifests('leaf', folder, 'v2.0.1', now, key.pubkey), manifests('desk', folder, 'leafdesk-v0.3.2', now, key.pubkey)];
    expect(Object.keys(leaf)).toEqual(['leaf.json', ABOUT_INSTALLER, ABOUT_RUNTIME]);
    expect(Object.keys(desk)).toEqual([ABOUT_DESK]);
    expect(readRelease(leaf['leaf.json'])).toEqual({ version: '2.0.1', minAndroid: 24, size: `this is ${FILES.leaf}`.length, url: `${REPO}/releases/download/v2.0.1/Leaf.apk` });
    for (const [about, is, tag, name] of [[desk[ABOUT_DESK], '0.3.1', 'leafdesk-v0.3.2', 'LeafDesk'], [leaf[ABOUT_INSTALLER], '2.0.1', 'v2.0.1', 'Leaf-Installer'], [leaf[ABOUT_RUNTIME], '2.0.1', 'v2.0.1', 'Leaf-Runtime']] as const) {
      const { version, platforms } = about as Manifest;
      expect(version).toBe(is);
      expect(tagIn(about as Manifest)).toBe(tag);
      expect(Object.keys(platforms).sort()).toEqual(['darwin-aarch64-app', 'darwin-x86_64-app', 'linux-x86_64-appimage', 'linux-x86_64-deb', 'linux-x86_64-rpm', 'windows-x86_64-nsis']);
      // Each kind gets its own.
      const base = `${REPO}/releases/download/${tag}/${name}`;
      expect(platforms['windows-x86_64-nsis'].url).toBe(`${base}-Windows.exe`);
      expect(platforms['linux-x86_64-appimage'].url).toBe(`${base}-Linux.AppImage`);
      expect(platforms['linux-x86_64-deb'].url).toBe(`${base}-Linux.deb`);
      expect(platforms['linux-x86_64-rpm'].url).toBe(`${base}-Linux.rpm`);
      for (const processor of ['aarch64', 'x86_64']) expect(platforms[`darwin-${processor}-app`].url).toBe(`${base}-Mac.app.tar.gz`);
      for (const { signature } of Object.values(platforms)) expect(signature).not.toBe('');
    }
  });

  test('is refused with something missing, unsigned, changed, or signed by another key', () => {
    const attempt = (change: (folder: string) => void, pubkey = key.pubkey) => () => {
      const folder = finished(key);
      change(folder);
      manifests('leaf', folder, 'v2.0.1', now, pubkey);
      manifests('desk', folder, 'leafdesk-v0.3.2', now, pubkey);
    };
    expect(attempt(() => {})).not.toThrow();
    expect(attempt((folder) => rmSync(join(folder, FILES.leaf)))).toThrow('missing');
    expect(attempt((folder) => rmSync(join(folder, `${FILES.deskDeb}.sig`)))).toThrow('no signature');
    expect(attempt((folder) => writeFileSync(join(folder, FILES.deskWindows), 'something else'))).toThrow('isn’t signed'.replace('’', "'"));
    expect(attempt(() => {}, signer().pubkey)).toThrow("isn't signed");
    // The real key: these were signed with the test's.
    expect(attempt(() => {}, updaterKey())).toThrow("isn't signed");
  });

  test('a signature that isn’t one is no trouble', () => {
    for (const wrong of ['', 'nonsense', packed(['a', 'b', 'c', 'd'])]) expect(isSigned(Buffer.from('x'), wrong, key.pubkey)).toBe(false);
  });

  test('needs only its own files', () => {
    const folder = finished(key);
    for (const name of [FILES.deskDeb, FILES.deskWindows]) rmSync(join(folder, name));
    expect(() => manifests('leaf', folder, 'v2.0.1', now, key.pubkey)).not.toThrow();
    expect(() => manifests('desk', folder, 'leafdesk-v0.3.2', now, key.pubkey)).toThrow('missing');
  });

  test('says what changed, and which of the other it goes with', () => {
    const said = notes('leaf', { version: '2.0.1', date: '2027-01-01', changes: [{ kind: 'fixed', text: 'A thing.' }, { kind: 'new', text: 'Another.' }] }, now);
    expect(said).toContain(`[LeafDesk 0.3.1](${REPO}/releases/tag/v2.1.0)`);
    expect(said.indexOf('### New')).toBeLessThan(said.indexOf('### Fixed'));
    expect(said).not.toContain('### Gone');
    expect(said).not.toContain(FILES.deskWindows);
    const desk = notes('desk', { version: '0.3.1', date: '2027-01-01', changes: [{ kind: 'improved', text: 'Desk.' }] }, now);
    expect(desk).toContain(`[Leaf 2.0.1](${REPO}/releases/tag/v2.0.1)`);
    expect(desk).toContain(FILES.deskWindows);
    expect(desk).not.toContain(FILES.leaf);
  });

  test('has both when they go together', () => {
    const folder = finished(key);
    const made = manifests('leaf', folder, 'v2.1.0', { leaf: '2.1.0', desk: '0.3.1' }, key.pubkey);
    expect(Object.keys(made)).toEqual(['leaf.json', ABOUT_INSTALLER, ABOUT_RUNTIME, ABOUT_DESK]);
    expect(tagIn(made[ABOUT_DESK] as Manifest)).toBe('v2.1.0');
    rmSync(join(folder, FILES.deskWindows));
    expect(() => manifests('leaf', folder, 'v2.1.0', now, key.pubkey)).toThrow('missing');
    const said = notes('leaf', { version: '2.1.0', date: '2027-01-01', changes: [] }, { leaf: '2.1.0', desk: '0.3.1' });
    expect(said).toContain(FILES.deskWindows);
    expect(said).not.toContain('Goes with');
  });

  test('says a copied app is the version it was, and what each was made from', () => {
    const made = manifests('leaf', finished(key), 'v2.0.1', now, key.pubkey, new Date(), { [ABOUT_INSTALLER]: { inputs: 'abc', version: '1.9.0' } });
    expect(made[ABOUT_INSTALLER]).toMatchObject({ version: '1.9.0', inputs: 'abc' });
    expect(made[ABOUT_RUNTIME]).toMatchObject({ version: '2.0.1' });
    expect(tagIn(made[ABOUT_INSTALLER] as Manifest)).toBe('v2.0.1');
  });

  test('only copies one made from the same', () => {
    expect(numberOf([['a', '1'], ['b', '2']])).toBe(numberOf([['b', '2'], ['a', '1']]));
    expect(numberOf([['a', '1']])).not.toBe(numberOf([['a', '2']]));
    expect(same({ inputs: 'abc' }, 'abc')).toBe(true);
    for (const last of [null, {}, { inputs: '' }, { inputs: 'abd' }]) expect(same(last, 'abc')).toBe(false);
  });

  test('knows which release a LeafDesk is in', () => {
    expect(tagOf('desk', '0.3.0')).toBe('v2.0.0');
    expect(tagOf('desk', '0.3.1')).toBe('v2.1.0');
    expect(tagOf('desk', '0.3.2')).toBe('leafdesk-v0.3.2');
    expect(tagOf('leaf', '2.0.0')).toBe('v2.0.0');
  });
});

describe('once it’s out', () => {
  const first = { tag: 'v2.0.0', files: [FILES.leaf, FILES.deskWindows, ABOUT_DESK] };
  // The one on a Leaf release leads elsewhere.
  const leaf = { tag: 'v2.0.1', files: [FILES.leaf, ABOUT_DESK] };
  const desk = (version: string) => ({ tag: `leafdesk-v${version}`, files: [FILES.deskWindows, ABOUT_DESK] });

  test('finds the newest of each, in whatever order they came out', () => {
    expect(newest([first])).toEqual({ leaf: 'v2.0.0', desk: 'v2.0.0' });
    expect(newest([leaf, first])).toEqual({ leaf: 'v2.0.1', desk: 'v2.0.0' });
    expect(newest([desk('0.3.1'), first])).toEqual({ leaf: 'v2.0.0', desk: 'leafdesk-v0.3.1' });
    expect(newest([desk('0.3.9'), leaf, desk('0.3.10'), first])).toEqual({ leaf: 'v2.0.1', desk: 'leafdesk-v0.3.10' });
  });

  test('counts a LeafDesk that came with a Leaf', () => {
    const together = { tag: 'v2.1.0', files: [FILES.leaf, FILES.deskWindows, ABOUT_DESK] };
    expect(newest([together, first])).toEqual({ leaf: 'v2.1.0', desk: 'v2.1.0' });
    expect(newest([desk('0.3.0'), together])).toEqual({ leaf: 'v2.1.0', desk: 'v2.1.0' });
    expect(newest([together, desk('0.3.2')])).toEqual({ leaf: 'v2.1.0', desk: 'leafdesk-v0.3.2' });
  });

  test('stops at anything odd', () => {
    expect(() => newest([])).toThrow();
    expect(() => newest([desk('0.3.1')])).toThrow('No Leaf');
    expect(() => newest([first, { tag: 'leafdesk-v0.3.1', files: [FILES.deskWindows] }])).toThrow(ABOUT_DESK);
    const at = (...tags: string[]) => ({ version: '1.0.0', pub_date: '', platforms: Object.fromEntries(tags.map((tag, i) => [String(i), { url: `${REPO}/releases/download/${tag}/a`, signature: '' }])) });
    expect(tagIn(at('v1', 'v1'))).toBe('v1');
    expect(() => tagIn(at('v1', 'v2'))).toThrow();
    expect(() => tagIn({ ...at(), platforms: { a: { url: 'https://example.com/releases/download/v1/a', signature: '' } } })).toThrow();
  });
});
