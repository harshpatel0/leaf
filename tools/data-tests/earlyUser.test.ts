/** The early-user mark: made once, and kept through a backup and restore (src/data/earlyUser.ts, storage.ts). */
import { beforeEach, expect, mock, test } from 'bun:test';

const saved = new Map<string, string>();
mock.module('react-native-mmkv', () => ({
  createMMKV: () => ({
    getString: (key: string) => saved.get(key),
    set: (key: string, value: string) => void saved.set(key, value),
    remove: (key: string) => saved.delete(key),
    getAllKeys: () => [...saved.keys()],
  }),
}));

const { markEarlyUser } = await import('@/data/earlyUser');
const { exportStorage, importStorage } = await import('@/data/storage');
const NAME = 'canopy.earlyUser.v1';

beforeEach(() => saved.clear());

test('it is made once', () => {
  markEarlyUser();
  const first = saved.get(NAME)!;
  expect(JSON.parse(first).since).toBeGreaterThan(0);
  saved.set(NAME, '{"since":5}');
  markEarlyUser();
  expect(saved.get(NAME)).toBe('{"since":5}');
});

test('a backup carries it to another phone', () => {
  saved.set(NAME, '{"since":5}');
  const backup = JSON.parse(JSON.stringify(exportStorage()));
  saved.clear();
  importStorage(backup);
  expect(saved.get(NAME)).toBe('{"since":5}');
});

test('a backup from before it leaves it alone', () => {
  markEarlyUser();
  const mine = saved.get(NAME);
  importStorage({ 'canopy.ui': '{}' });
  expect(saved.get(NAME)).toBe(mine);
});
