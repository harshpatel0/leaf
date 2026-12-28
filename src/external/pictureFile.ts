import { Directory, File, Paths } from 'expo-file-system';

import { isAppUrl, isPackUrl } from '@/external/address';
import { askImage, copyPicture } from '@/external/ask';
import { packPicture } from '@/external/packs';
import { newId } from '@/utils/newId';

/** Where a picture from a source is put so it can be shown (images.ts says why). LeafDesk has its own in its place. */
let folder: Directory | null = null;

/** Emptied the first time it's used after a start: nothing from last time is looked up again. */
function openFolder(): Directory {
  if (folder) return folder;
  const dir = new Directory(Paths.cache, 'remote-cards');
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });
  folder = dir;
  return dir;
}

/** Null when it can't be had. */
export async function download(server: string, src: string): Promise<string | null> {
  try {
    // Already a file of Leaf's own.
    if (isPackUrl(server)) return packPicture(server, src);
    if (isAppUrl(server)) {
      const copy = new File(openFolder(), newId());
      return (await copyPicture(server, src, copy.uri)) ? copy.uri : null;
    }
    const { bytes, extension } = await askImage(server, src);
    const file = new File(openFolder(), `${newId()}.${extension}`);
    file.write(bytes);
    return file.uri;
  } catch {
    return null;
  }
}
