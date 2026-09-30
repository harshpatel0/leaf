/**
 * Some music apps put a recommendation label where the artist goes ("Recommended
 * for you", "Suggested for you", "Picked for you", "Made for you"), on its own
 * or tacked onto the artist ("Radiohead • Recommended"). That isn't an artist:
 * strip it out, and flag the track as recommended so the UI can show a sparkle.
 */
const LABEL = /^(recommended|suggested|picked|made|chosen|selected)(\s+(for|to)\s+you)?$|^for\s+you$|^you\s+might\s+like$|^because\s+you\s+(listened|liked)\b.*$/i;
const SEPARATORS = /\s+[•·|– - -]\s+/;

export interface CleanArtist {
  /** The real artist, or null when the field only held a label. */
  artist: string | null;
  /** The app is suggesting this track to you. */
  recommended: boolean;
}

export function cleanArtist(raw: string | null | undefined): CleanArtist {
  if (!raw) return { artist: null, recommended: false };
  const parts = raw.split(SEPARATORS).map((part) => part.trim()).filter(Boolean);
  const kept = parts.filter((part) => !LABEL.test(part));
  const recommended = kept.length !== parts.length;
  return { artist: kept.length > 0 ? kept.join(' · ') : null, recommended };
}

/** One line for pins and summaries: "Song · Artist", with ✦ when it's a recommendation. */
export function mediaLine(title: string, rawArtist: string | null | undefined): string {
  const { artist, recommended } = cleanArtist(rawArtist);
  const tail = [artist, recommended ? '✦' : null].filter(Boolean).join(' ');
  return tail ? `${title} · ${tail}` : title;
}
