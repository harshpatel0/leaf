import { afterAll, describe, expect, test } from 'bun:test';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { REPO } from '../../src/consts/links';
import { isNewer, readRelease } from '../../src/updates/release';

import { ABOUT_LEAF, checkTag, FILES, isSigned, manifests, notes, ROOT, updaterKey, versions } from './release';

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

const SIGNED = [FILES.leaf, FILES.deskWindows, FILES.deskAppImage, FILES.deskDeb, FILES.deskRpm, FILES.installerWindows, FILES.installerAppImage, FILES.installerDeb, FILES.installerRpm];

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
    expect(() => checkTag(`v${leaf}`, { leaf, desk })).not.toThrow();
    expect(() => checkTag('v0.0.1', { leaf, desk })).toThrow();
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
    const made = manifests(finished(key), 'v2.0.1', now, key.pubkey);
    expect(readRelease(made['leaf.json'])).toEqual({ version: '2.0.1', minAndroid: 24, size: `this is ${FILES.leaf}`.length, url: `${REPO}/releases/download/v2.0.1/Leaf.apk` });
    for (const [file, is, name] of [['leafdesk.json', '0.3.1', 'LeafDesk'], ['leaf-installer.json', '2.0.1', 'Leaf-Installer']] as const) {
      const { version, platforms } = made[file];
      expect(version).toBe(is);
      expect(Object.keys(platforms).sort()).toEqual(['linux-x86_64-appimage', 'linux-x86_64-deb', 'linux-x86_64-rpm', 'windows-x86_64-nsis']);
      // Each kind gets its own.
      const base = `${REPO}/releases/download/v2.0.1/${name}`;
      expect(platforms['windows-x86_64-nsis'].url).toBe(`${base}-Windows.exe`);
      expect(platforms['linux-x86_64-appimage'].url).toBe(`${base}-Linux.AppImage`);
      expect(platforms['linux-x86_64-deb'].url).toBe(`${base}-Linux.deb`);
      expect(platforms['linux-x86_64-rpm'].url).toBe(`${base}-Linux.rpm`);
      for (const { signature } of Object.values(platforms)) expect(signature).not.toBe('');
    }
  });

  test('is refused with something missing, unsigned, changed, or signed by another key', () => {
    const attempt = (change: (folder: string) => void, pubkey = key.pubkey) => () => {
      const folder = finished(key);
      change(folder);
      manifests(folder, 'v2.0.1', now, pubkey);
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

  test('says what changed', () => {
    const said = notes({ version: '2.0.1', date: '2027-01-01', changes: [{ kind: 'fixed', text: 'A thing.' }, { kind: 'new', text: 'Another.' }] }, { version: '0.3.1', date: '2027-01-01', changes: [{ kind: 'improved', text: 'Desk.' }] }, now);
    expect(said).toContain('Leaf 2.0.1 and LeafDesk 0.3.1');
    expect(said.indexOf('### New')).toBeLessThan(said.indexOf('### Fixed'));
    expect(said.indexOf('## LeafDesk 0.3.1')).toBeLessThan(said.indexOf('Desk.'));
    expect(said).not.toContain('### Gone');
  });
});
