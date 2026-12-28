// Copyright (c) 2026 Harsh Patel. MIT licence: ../LICENSE
/**
 * The service this card is for. This is the only file that knows about it: replace the made-up one below with the real API.
 * Every function takes one person's own credential, so there's no way to ask for "someone's" data by accident.
 */

export interface Credential {
  token: string;
  /** For OAuth: keep what's needed to refresh, and refresh inside this file. */
  refresh?: string;
  expires?: number;
}

export interface Task {
  id: string;
  title: string;
}

/** Thrown when the service no longer takes the credential, so the card asks the person to connect again. */
export class SignedOut extends Error {}

export const SERVICE = 'Example Tasks';

const pretend = new Map<string, Task[]>();
const tasksOf = (credential: Credential) => {
  if (credential.token === 'expired') throw new SignedOut();
  let tasks = pretend.get(credential.token);
  if (!tasks) pretend.set(credential.token, (tasks = [{ id: '1', title: 'Water the plants' }, { id: '2', title: 'Put the bins out' }]));
  return tasks;
};

/** Turns what was typed on the connect page into a credential, after checking the service takes it. Null: it doesn't. */
export async function signIn(typed: string): Promise<Credential | null> {
  const token = typed.trim();
  return token && token !== 'expired' ? { token } : null;
}

export async function tasks(credential: Credential): Promise<Task[]> {
  return [...tasksOf(credential)];
}

export async function finish(credential: Credential, id: string): Promise<void> {
  const list = tasksOf(credential);
  const at = list.findIndex((task) => task.id === id);
  if (at >= 0) list.splice(at, 1);
}
