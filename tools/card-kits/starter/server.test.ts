// Copyright (c) 2026 Harsh Patel. MIT licence: ../LICENSE
/** `bun test ./starter`: people only ever see their own account. Keep these passing with your own service. */
import { expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sealed } from '../leafcards';

process.env.ACCOUNTS_FILE = join(mkdtempSync(join(tmpdir(), 'cards-')), 'accounts.json');
process.env.PUBLIC_URL = 'https://cards.example.com';
const { add } = await import('./accounts');
const { answer } = await import('./server');

const sam = add('sam');
const kim = add('kim');
let events = 0;

async function ask(key: string, action?: string, value?: string) {
  const seal = await sealed(key, 'tasks', { version: 3, settings: {}, card: 'test', ...(action ? { ask: 'event', event: { id: `e${events++}`, action, value } } : { ask: 'render' }) });
  const response = await answer(new Request('http://localhost/tasks', { method: 'POST', headers: seal.headers, body: seal.body }));
  expect(response.status).toBe(200);
  return new TextDecoder().decode(await seal.open(new Uint8Array(await response.arrayBuffer())));
}

async function signInAs(key: string, token: string) {
  const url = (await ask(key)).match(/url="([^"]+)"/)![1].replace('https://cards.example.com', 'http://localhost');
  const post = () => answer(new Request(url, { method: 'POST', body: new URLSearchParams({ token }) }));
  expect((await post()).status).toBe(200);
  // A link works once.
  expect((await post()).status).toBe(410);
}

test('without a key, nothing is said', async () => {
  const response = await answer(new Request('http://localhost/', { method: 'POST', body: '{"ask":"describe"}', headers: { 'Content-Type': 'application/json' } }));
  expect(response.status).toBe(401);
});

test('each person has their own account', async () => {
  await signInAs(sam, 'sams-token');
  expect(await ask(kim)).toContain('Connect your');
  await signInAs(kim, 'kims-token');
  expect(await ask(sam, 'done', '1')).not.toContain('Water the plants');
  expect(await ask(kim)).toContain('Water the plants');
});

test('disconnecting is only for yourself', async () => {
  expect(await ask(sam, 'disconnect')).toContain('Connect your');
  expect(await ask(kim)).toContain('to do');
});
