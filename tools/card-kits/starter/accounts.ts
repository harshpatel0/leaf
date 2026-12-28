// Copyright (c) 2026 Harsh Patel. MIT licence: ../LICENSE
/**
 * Who's who. Each person has a Leaf access key (who's asking) and, once connected, their own credential for the service.
 * Both are secrets: they're kept in one file only this user can read. Keep it out of git.
 */
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { makeKey } from '../leafcards';
import type { Credential } from './service';

const FILE = process.env.ACCOUNTS_FILE ?? new URL('accounts.json', import.meta.url).pathname;

type Accounts = Record<string, { key: string; credential?: Credential }>;

/** Read each time, so a person added or removed on the command line counts straight away. */
const read = (): Accounts => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {});

function write(accounts: Accounts) {
  writeFileSync(`${FILE}.new`, JSON.stringify(accounts, null, 2), { mode: 0o600 });
  chmodSync(`${FILE}.new`, 0o600);
  renameSync(`${FILE}.new`, FILE);
}

const find = (accounts: Accounts, person: string) => (Object.hasOwn(accounts, person) ? accounts[person] : undefined);

export const keyOf = (person: string) => find(read(), person)?.key ?? null;
export const credentialOf = (person: string) => find(read(), person)?.credential ?? null;

export function add(person: string): string {
  const accounts = read();
  if (find(accounts, person)) throw new Error(`${person} is already there`);
  const key = makeKey(person);
  write({ ...accounts, [person]: { key } });
  return key;
}

export function remove(person: string) {
  const accounts = read();
  delete accounts[person];
  write(accounts);
}

export function connect(person: string, credential: Credential | null) {
  const accounts = read();
  const account = find(accounts, person);
  if (!account) throw new Error(`There's nobody called ${person}`);
  write({ ...accounts, [person]: { key: account.key, ...(credential && { credential }) } });
}
