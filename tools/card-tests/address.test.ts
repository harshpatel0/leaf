/** Which addresses Leaf will ask (src/external/address.ts). */
import { expect, test } from 'bun:test';

import { checkAddress, hostOf, keyIdOf, routeOf } from '../../src/external/address';
import { makeKey } from '../card-kits/leafcards';

const allowed = (address: string, http = true) => checkAddress(address, http).url;

test.each([
  ['cards.example.com', 'https://cards.example.com/'],
  ['192.168.1.20:18080', 'http://192.168.1.20:18080/'],
  ['100.64.0.1:18080', 'http://100.64.0.1:18080/'],
  ['homeserver:18080', 'http://homeserver:18080/'],
  ['http://sam-cards.local', 'http://sam-cards.local/'],
  ['box.tail1.ts.net', 'https://box.tail1.ts.net/'],
  ['http://box.tail1.ts.net/', 'http://box.tail1.ts.net/'],
  ['http://[fd7a:115c:a1e0::1]:80/', 'http://[fd7a:115c:a1e0::1]/'],
])('%s is fine', (typed, address) => {
  expect(allowed(typed)).toBe(address);
});

test.each(['http://example.com', 'http://8.8.8.8', 'http://100.63.0.1', 'http://100.128.0.1', 'http://172.32.0.1', 'http://172.15.0.1', 'http://11.0.0.1', 'http://192.168.1.1.evil.com', 'http://10.evil.com', 'http://local.evil.com', 'http://192.168.1.1@evil.com', 'http://134744072', 'ftp://10.0.0.1', 'https://u:p@x.com', 'http://[2001:db8::1]', ''])('%p is refused', (typed) => {
  expect(allowed(typed)).toBeNull();
});

test('http has to be switched on', () => {
  expect(allowed('http://192.168.1.2', false)).toBeNull();
  expect(checkAddress('192.168.1.2:18080', false).problem).toMatch(/Allow http/);
});

test('each card has its own addresses, and a query is kept', () => {
  expect(routeOf('http://a:1', 'disk')).toBe('http://a:1/disk');
  expect(routeOf('https://a/cards/?h=1', 'disk', 'ataglance')).toBe('https://a/cards/disk/ataglance?h=1');
  expect(hostOf('https://a.com:8443/x')).toBe('a.com:8443');
});

test('an access key can come with the address, and isn’t part of it', () => {
  const key = makeKey('sam');
  expect(checkAddress(`192.168.1.2:8080#${key}`, true)).toEqual({ url: 'http://192.168.1.2:8080/', key, problem: null });
  expect(checkAddress('https://a.b/x#nope', false)).toMatchObject({ url: 'https://a.b/x', key: null });
  expect(keyIdOf(key)).toBe('sam');
  expect(keyIdOf(`${key}x`)).toBeNull();
});
