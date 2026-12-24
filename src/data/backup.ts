import { reloadAppAsync } from 'expo';
import { Directory, File } from 'expo-file-system';
import { Alert } from 'react-native';

import { exportStorage, importStorage } from '@/data/storage';
import { restartApp } from '@/native/apps';
import { pad } from '@/utils/formatTime';

const FORMAT = 'leaf-backup';
const VERSION = 1;

/** Asks for a folder and saves everything there as one JSON file. Returns its name, or null if cancelled. */
export async function backupToFile(): Promise<string | null> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch {
    return null;
  }
  // The local date: toISOString() is UTC, which is still yesterday on an Australian morning.
  const now = new Date();
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const name = `leaf-backup-${stamp}-${Date.now() % 100000}.json`;
  const file = folder.createFile(name, 'application/json');
  file.write(JSON.stringify({ format: FORMAT, version: VERSION, savedAt: Date.now(), data: exportStorage() }));
  return name;
}

/**
 * Asks for a backup file and writes it over the saved setup. Returns how many
 * entries came back (0 = nothing picked); throws if the file isn't a backup.
 * The running app still has the old state in memory - restart to load it.
 */
async function restoreFromFile(): Promise<number> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
  if (picked.canceled) return 0;
  const parsed = JSON.parse(await picked.result.text()) as { format?: string; data?: Record<string, unknown> };
  if (parsed.format !== FORMAT || !parsed.data || typeof parsed.data !== 'object') throw new Error('Not a Leaf backup');
  return importStorage(parsed.data);
}

/** Asks first, then picks a backup, writes it over the saved setup and restarts Leaf so it loads. Used by Settings and first-run setup. */
export function confirmRestore() {
  Alert.alert('Restore from a backup?', 'This replaces your current setup with the backup, then restarts Leaf.', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Choose file',
      onPress: () => {
        restoreFromFile()
          .then((count) => {
            if (count === 0) return;
            if (!restartApp()) void reloadAppAsync('Restored from backup').catch(() => {});
          })
          .catch(() => Alert.alert('Couldn’t restore', 'That file isn’t a Leaf backup.'));
      },
    },
  ]);
}
