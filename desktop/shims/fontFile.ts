import { Asset } from 'expo-asset';

import type { FontFace } from '@/root/widgets/notes/fontFile';

/** A computer rarely has Roboto, and Android's comes in every weight. */
export const ROBOTO: FontFace[] = [
  { weight: 400, module: require('@expo-google-fonts/roboto/400Regular/Roboto_400Regular.ttf') },
  { weight: 400, italic: true, module: require('@expo-google-fonts/roboto/400Regular_Italic/Roboto_400Regular_Italic.ttf') },
  { weight: 700, module: require('@expo-google-fonts/roboto/700Bold/Roboto_700Bold.ttf') },
  { weight: 800, module: require('@expo-google-fonts/roboto/800ExtraBold/Roboto_800ExtraBold.ttf') },
  { weight: 900, module: require('@expo-google-fonts/roboto/900Black/Roboto_900Black.ttf') },
];

export async function fontBytes(module: number): Promise<Uint8Array> {
  const answer = await fetch(Asset.fromModule(module).uri);
  if (!answer.ok) throw new Error('Font file not found');
  return new Uint8Array(await answer.arrayBuffer());
}
