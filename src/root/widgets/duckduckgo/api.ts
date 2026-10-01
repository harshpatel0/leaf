/** What DuckDuckGo's instant-answer service knows about a query. */
export interface Answer {
  /** A direct answer ("4", a conversion, a definition) - the big one when there is one. */
  answer: string | null;
  heading: string | null;
  /** The encyclopaedia-style summary. */
  abstract: string | null;
  source: string | null;
  sourceUrl: string | null;
  image: string | null;
  related: { text: string; url: string }[];
}

export const searchUrl = (query: string) => `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;

interface Topic {
  Text?: string;
  FirstURL?: string;
  /** A group of topics ("Name" + "Topics") rather than one. */
  Topics?: Topic[];
}

interface Response {
  Heading?: string;
  AbstractText?: string;
  AbstractSource?: string;
  AbstractURL?: string;
  Image?: string;
  Answer?: unknown;
  Definition?: string;
  DefinitionSource?: string;
  DefinitionURL?: string;
  RelatedTopics?: Topic[];
}

const clean = (text: string | undefined | null): string | null => {
  const trimmed = text?.trim();
  return trimmed ? trimmed : null;
};

function flatten(topics: Topic[] | undefined): { text: string; url: string }[] {
  return (topics ?? []).flatMap((topic) =>
    topic.Topics ? flatten(topic.Topics) : topic.Text && topic.FirstURL ? [{ text: topic.Text, url: topic.FirstURL }] : [],
  );
}

/** The instant answer for `query`; every field null / empty when DuckDuckGo has nothing to say. */
export async function fetchAnswer(query: string): Promise<Answer> {
  const res = await fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1&t=leaf`);
  if (!res.ok) throw new Error('DuckDuckGo didn’t answer');
  const json = (await res.json()) as Response;

  const image = clean(json.Image);
  // Calculations and conversions come back as text; some answers are objects - only text is shown.
  const direct = typeof json.Answer === 'string' ? clean(json.Answer) : null;
  const definition = clean(json.Definition);
  return {
    answer: direct,
    heading: clean(json.Heading),
    abstract: clean(json.AbstractText) ?? definition,
    source: clean(json.AbstractSource) ?? clean(json.DefinitionSource),
    sourceUrl: clean(json.AbstractURL) ?? clean(json.DefinitionURL),
    image: image ? (image.startsWith('http') ? image : `https://duckduckgo.com${image}`) : null,
    related: flatten(json.RelatedTopics).slice(0, 6),
  };
}

export const hasAnswer = (a: Answer) => !!(a.answer || a.abstract || a.related.length > 0);
