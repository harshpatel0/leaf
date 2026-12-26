import { File, Paths } from 'expo-file-system';

import { PRESET_BACKGROUNDS, presetWideUrl } from '@/consts/backgrounds';
import { unsplashKey, useBackgroundStore } from '@/data/backgroundStore';
import { unsplashRawUrl, unsplashWideUrl } from '@/data/unsplash';

/** Where the whole photo is, when what's behind Leaf is a phone-shaped crop of one from Unsplash. */
async function wideUrl(): Promise<string | null> {
  const { presetId, unsplash } = useBackgroundStore.getState();
  const preset = PRESET_BACKGROUNDS.find((p) => p.id === presetId);
  if (preset?.source === 'unsplash') return presetWideUrl(preset);
  if (!unsplash) return null;
  if (unsplash.raw) return unsplashWideUrl(unsplash.raw);
  // Chosen before that was kept.
  const key = unsplashKey();
  return key ? unsplashWideUrl(await unsplashRawUrl(unsplash.id, key)) : null;
}

/** What it's being got for. A try that fails isn't made again until Leaf restarts or another picture is chosen. */
let tried: string | null = null;

/**
 * Keeps the whole photo as well as the crop Leaf draws, for a computer's wide screen. Only called while one is there to show it, so
 * nobody else downloads or stores it.
 */
export async function keepWideBackground(): Promise<void> {
  const { source, photoUri, wide } = useBackgroundStore.getState();
  if (source !== 'photo' || !photoUri || wide?.of === photoUri || tried === photoUri) return;
  tried = photoUri;
  const target = new File(Paths.document, `canopy-background-wide-${Date.now()}.jpg`);
  try {
    const url = await wideUrl();
    if (!url) return;
    await File.downloadFileAsync(url, target);
    if (target.size === 0) throw new Error('it came out empty');
    // Another was chosen meanwhile.
    if (useBackgroundStore.getState().photoUri !== photoUri) throw new Error('no longer wanted');
    useBackgroundStore.setState({ wide: { of: photoUri, uri: target.uri } });
  } catch {
    // The crop does until next time.
    try {
      if (target.exists) target.delete();
    } catch {
      // Nothing was written.
    }
  }
}
