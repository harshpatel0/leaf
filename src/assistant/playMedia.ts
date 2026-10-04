import * as IntentLauncher from 'expo-intent-launcher';

/**
 * Plays `query` (a song, "song by artist", an album, a playlist): the same "play from search" request a voice assistant
 * makes, left open to any music app. Android picks the app, or asks which one with its own "complete action using" dialog.
 * No account access, key or network from Leaf - the app itself does the searching.
 */
export async function playMedia(query: string): Promise<void> {
  try {
    await IntentLauncher.startActivityAsync('android.media.action.MEDIA_PLAY_FROM_SEARCH', {
      extra: { query, 'android.intent.extra.focus': 'vnd.android.cursor.item/*' },
    });
  } catch {
    // No music app takes the request.
  }
}
