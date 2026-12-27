import { expect, test } from 'bun:test';

import { updateGlance } from '../../src/updates/glance';

const none = { newer: null, getting: null, step: null, said: null, have: null, now: 1000 } as const;

test('At a Glance says where an update has got to', () => {
  expect(updateGlance(none)).toBeNull();
  expect(updateGlance({ ...none, newer: '2.1.0' })?.text).toBe('Tap to update');
  expect(updateGlance({ ...none, newer: '2.1.0', said: 'It didn’t.' })?.text).toBe('It didn’t.');
  expect(updateGlance({ ...none, newer: '2.1.0', getting: 0 })?.progress).toBe(0);
  expect(updateGlance({ ...none, newer: '2.1.0', step: 'waiting' })?.title).toBe('Leaf 2.1.0 is ready');
  expect(updateGlance({ ...none, newer: '2.1.0', step: 'asks' })?.text).toBe('Tap to finish updating');
});

test('one swiped away stays away while it downloads', () => {
  const at = (getting: number) => updateGlance({ ...none, newer: '2.1.0', getting })?.sig;
  expect(at(0.1)).toBe(at(0.9)!);
});

test('the news of one that went in lasts three days, and a newer one comes first', () => {
  const have = { version: '2.1.0', at: 1000 };
  expect(updateGlance({ ...none, have })?.news).toBe(true);
  expect(updateGlance({ ...none, have, now: 1000 + 4 * 24 * 3600_000 })).toBeNull();
  expect(updateGlance({ ...none, have, newer: '2.2.0' })?.news).toBeUndefined();
});
