/** One YouTube search result. */
export interface VideoResult {
  id: string;
  title: string;
  channel: string;
  /** Medium thumbnail (320x180). */
  thumb: string | null;
  /** Epoch ms it was published. */
  publishedAt: number | null;
}

export const videoUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const searchUrl = (query: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** The API sends titles HTML-escaped (&amp; &#39; …). */
function decode(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

interface SearchResponse {
  items?: {
    id?: { videoId?: string };
    snippet?: {
      title?: string;
      channelTitle?: string;
      publishedAt?: string;
      thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
    };
  }[];
  error?: { code?: number; message?: string; errors?: { reason?: string }[] };
}

/** Videos matching `query`, via the YouTube Data API (a search costs 100 of the day's 10,000 free units). */
export async function searchYouTube(key: string, query: string, max = 8): Promise<VideoResult[]> {
  const url =
    'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&safeSearch=none' +
    `&maxResults=${max}&q=${encodeURIComponent(query)}&key=${encodeURIComponent(key)}`;
  const res = await fetch(url);
  const json = (await res.json().catch(() => ({}))) as SearchResponse;
  if (!res.ok || json.error) {
    const reason = json.error?.errors?.[0]?.reason;
    if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') throw new Error('Today’s free YouTube searches are used up');
    if (reason === 'keyInvalid' || reason === 'API_KEY_INVALID' || res.status === 400) throw new Error('YouTube didn’t accept that key');
    if (reason === 'accessNotConfigured' || res.status === 403) throw new Error('Turn on “YouTube Data API v3” for that key');
    throw new Error(json.error?.message ?? 'YouTube didn’t answer');
  }
  return (json.items ?? []).flatMap((item) => {
    const id = item.id?.videoId;
    if (!id || !item.snippet) return [];
    const published = item.snippet.publishedAt ? Date.parse(item.snippet.publishedAt) : NaN;
    return [
      {
        id,
        title: decode(item.snippet.title ?? ''),
        channel: decode(item.snippet.channelTitle ?? ''),
        thumb: item.snippet.thumbnails?.medium?.url ?? item.snippet.thumbnails?.default?.url ?? null,
        publishedAt: Number.isFinite(published) ? published : null,
      },
    ];
  });
}
