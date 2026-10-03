import * as IntentLauncher from 'expo-intent-launcher';
import { Linking } from 'react-native';

export const SPOTIFY = 'com.spotify.music';

/**
 * Plays `query` (a song, "song by artist", an album, a playlist) in Spotify: the same "play from search" request a voice
 * assistant makes, aimed at Spotify, which starts the best match. No Spotify account access, key or network from Leaf -
 * Spotify itself does the searching. If Spotify won't take the request, its own search page opens instead.
 */
export async function playOnSpotify(query: string): Promise<void> {
  try {
    await IntentLauncher.startActivityAsync('android.media.action.MEDIA_PLAY_FROM_SEARCH', {
      packageName: SPOTIFY,
      extra: { query, 'android.intent.extra.focus': 'vnd.android.cursor.item/*' },
    });
  } catch {
    await Linking.openURL(`spotify:search:${encodeURIComponent(query)}`).catch(() => undefined);
  }
}
