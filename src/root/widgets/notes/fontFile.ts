import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

/** A font with its weight, for an @font-face. */
export interface FontFace {
  module: number;
  weight: number;
  italic?: boolean;
}

/** Roboto's files, where the system may not have it. Android always does (LeafDesk's stand-in has some). */
export const ROBOTO: FontFace[] = [];

/** The bytes of a font Leaf comes with. */
export async function fontBytes(module: number): Promise<Uint8Array> {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error('Font file not found');
  return new Uint8Array(await new File(asset.localUri).arrayBuffer());
}
