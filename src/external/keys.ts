import * as SecureStore from 'expo-secure-store';

import { keyIdOf } from '@/external/address';
import { useRemoteStore } from '@/external/store';

/**
 * Where access keys are kept: encrypted by Android's Keystore, apart from everything else Leaf saves. They're never in a backup
 * (plugins/withoutKeysInBackup.js) or shown again; the server's entry only knows whose key it has (`keyId`).
 */
const nameOf = (serverId: string) => `card-key.${serverId}`;

/** Being tried: for an address that isn't added yet, or instead of a server's saved key. */
const trying = new Map<string, string>();

/** Uses a key for an address from now on, without saving it. Null: stops. */
export function tryKey(url: string, key: string | null): void {
  if (key) trying.set(url, key);
  else trying.delete(url);
}

/** The key for a server; null: it has none; 'lost': it had one, which didn't come along (a restored backup, a new phone). */
export async function keyFor(url: string): Promise<string | null> {
  const mine = trying.get(url);
  if (mine) return mine;
  const server = useRemoteStore.getState().servers.find((s) => s.url === url);
  if (!server?.keyId) return null;
  return (await SecureStore.getItemAsync(nameOf(server.id)).catch(() => null)) ?? 'lost';
}

export async function saveKey(serverId: string, key: string): Promise<void> {
  await SecureStore.setItemAsync(nameOf(serverId), key);
  useRemoteStore.getState().setKeyId(serverId, keyIdOf(key));
}

export async function deleteKey(serverId: string): Promise<void> {
  // Forgotten here first: whatever happens to the file, it's not used again.
  useRemoteStore.getState().setKeyId(serverId, null);
  await SecureStore.deleteItemAsync(nameOf(serverId)).catch(() => {});
}
