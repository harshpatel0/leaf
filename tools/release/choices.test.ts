import { expect, test } from 'bun:test';

import { ownPlace, readRelease } from '../../src/updates/release';

test('someone’s own folder of releases', () => {
  const { newest, from } = ownPlace('https://github.com/you/leaf/releases/latest/download/');
  expect(newest).toBe('https://github.com/you/leaf/releases/latest/download/leaf.json');
  const release = { version: '2.0.1', minAndroid: 24, size: 1, url: 'https://github.com/you/leaf/releases/download/v2.0.1/Leaf.apk' };
  expect(readRelease(release, from)).toEqual(release);
  expect(readRelease(release)).toBeNull();
});
