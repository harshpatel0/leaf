import { mmkvStorage } from '@/data/storage';

/**
 * 1.12-1.13 had a second interface style, Metro. This clears what it saved and, if it was on, brings
 * back the look Ratio had. It works on the saved JSON, so it has to run before `uiStore` loads.
 * It runs on every start (a restored backup can bring Metro's settings back) and does nothing once they're gone.
 */
export function removeMetroSettings() {
  mmkvStorage.removeItem('canopy.metro');

  const raw = mmkvStorage.getItem('canopy.ui');
  // Every other start: nothing of Metro's in there, so don't parse it twice.
  if (typeof raw !== 'string' || !/"interfaceId"|"savedLooks"|"open-sans"/.test(raw)) return;
  try {
    const saved = JSON.parse(raw);
    const { interfaceId, savedLooks, ...state } = saved.state;
    if (interfaceId === 'metro') {
      // Whatever is missing here falls back to the store's defaults.
      for (const key of ['theme', 'accent', 'accentTone', 'surfaceStyle', 'fontFamily']) delete state[key];
      Object.assign(state, savedLooks?.ratio);
    }
    // Open Sans came and went with Metro, and an unknown font crashes every screen.
    if (state.fontFamily === 'open-sans') delete state.fontFamily;
    mmkvStorage.setItem('canopy.ui', JSON.stringify({ ...saved, state }));
  } catch {
    // Not readable: leave it for the store to deal with.
  }
}
