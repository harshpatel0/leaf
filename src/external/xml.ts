/**
 * A small, strict XML reader for external cards: elements, attributes, text, comments and CDATA. A DOCTYPE is refused, and with
 * it custom entities, which are how XML is used to attack whatever reads it. Mistakes are reported with their line.
 *
 * No imports, like format.ts.
 */
export class XmlError extends Error {}

export interface XmlElement {
  name: string;
  attributes: Map<string, string>;
  children: XmlElement[];
  /** The text directly inside it. A line break in the file counts as a space; `&#10;` is a real one. */
  text: string;
  /** That text and its children, in the order they came: for text with words picked out in it. */
  content: (string | XmlElement)[];
  /** The line it starts on. */
  line: number;
}

const MAX_DEPTH = 24;
const MAX_ELEMENTS = 3_000;

const NAME = /[A-Za-z_][\w.:-]*/y;
const SPACE = /[ \t\r\n]*/y;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/**
 * Text laid out over several lines, as one: the space around each line break becomes a single space. Done line by line, as a
 * pattern for it takes minutes on a long enough run of spaces, and a server could send one.
 */
function joinLines(raw: string): string {
  const lines = raw.split('\n');
  const last = lines.length - 1;
  if (last === 0) return raw;
  return lines
    .map((line, i) => (i === 0 ? line.trimEnd() : i === last ? line.trimStart() : line.trim()))
    .filter((line, i) => line !== '' || i === 0 || i === last)
    .join(' ');
}

export function parseXml(input: string): XmlElement {
  const source = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  let at = 0;

  const fail = (what: string, where = at): never => {
    let line = 1;
    for (let i = source.indexOf('\n'); i !== -1 && i < where; i = source.indexOf('\n', i + 1)) line += 1;
    throw new XmlError(`${what} (line ${line})`);
  };
  const match = (pattern: RegExp): string => {
    pattern.lastIndex = at;
    const found = pattern.exec(source)?.[0] ?? '';
    at += found.length;
    return found;
  };
  /** Everything up to `end`, which is stepped over. */
  const until = (end: string, what: string): string => {
    const stop = source.indexOf(end, at);
    if (stop === -1) return fail(`${what} is never closed`);
    const inside = source.slice(at, stop);
    at = stop + end.length;
    return inside;
  };
  const decode = (raw: string, where: number): string =>
    raw.replace(/&([^;&\s]{0,12};)?/g, (whole: string, body: string | undefined, offset: number) => {
      const name = body?.slice(0, -1) ?? '';
      if (Object.hasOwn(ENTITIES, name)) return ENTITIES[name];
      const code = /^#x[0-9a-f]+$/i.test(name) ? parseInt(name.slice(2), 16) : /^#\d+$/.test(name) ? Number(name.slice(1)) : NaN;
      const allowed = code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff));
      return allowed ? String.fromCodePoint(code) : fail(body ? `“${whole}” isn’t something XML knows` : 'An “&” has to be written “&amp;”', where + offset);
    });

  const open: XmlElement[] = [];
  let root: XmlElement | null = null;
  let count = 0;
  // Counted along the way: from the top for each element would take too long in a big answer.
  let line = 1;
  let counted = 0;

  const addText = (text: string) => {
    const inside = open.at(-1);
    if (inside) {
      inside.text += text;
      if (text) inside.content.push(text);
    }
    else if (text.trim()) fail(root ? 'There’s something after the end' : 'It isn’t XML');
  };

  while (at < source.length) {
    if (source[at] !== '<') {
      const start = at;
      const next = source.indexOf('<', at);
      at = next === -1 ? source.length : next;
      const raw = source.slice(start, at);
      // Checked before moving on, so the line reported is the text's own.
      if (open.length === 0 && raw.trim()) fail(root ? 'There’s something after the end' : 'It isn’t XML', start);
      // Laid out over several lines in the file, it's still one line of text. Before decoding, so &#10; stays.
      decode(raw, start);
      addText(decode(joinLines(raw), start));
    } else if (source.startsWith('<!--', at)) {
      at += 4;
      until('-->', 'A comment');
    } else if (source.startsWith('<![CDATA[', at)) {
      at += 9;
      addText(until(']]>', 'A CDATA section'));
    } else if (source.startsWith('<?xml', at) && at === 0) {
      const encoding = /encoding\s*=\s*["']([^"']*)/i.exec(until('?>', 'The <?xml …?> line'))?.[1];
      if (encoding && !/^(utf-?8|us-ascii)$/i.test(encoding)) fail('It has to be UTF-8', 0);
    } else if (source.startsWith('<!', at) || source.startsWith('<?', at)) {
      fail('DOCTYPE and other declarations aren’t allowed');
    } else if (source.startsWith('</', at)) {
      const start = at;
      at += 2;
      const name = match(NAME);
      match(SPACE);
      const last = open.pop();
      if (!last || last.name !== name || source[at] !== '>') return fail(last ? `<${last.name}> is closed by </${name}>` : `</${name}> closes nothing`, start);
      at += 1;
      last.text = last.text.trim();
    } else {
      const start = at;
      at += 1;
      const name = match(NAME);
      if (!name) fail('A “<” has to be written “&lt;”', start);
      if (open.length === 0 && root) fail('There’s something after the end', start);
      count += 1;
      if (count > MAX_ELEMENTS) fail('It has too many elements', start);
      if (open.length >= MAX_DEPTH) fail('Its elements are nested too deep', start);
      for (; counted < start; counted++) if (source[counted] === '\n') line += 1;
      const element: XmlElement = { name, attributes: new Map(), children: [], text: '', content: [], line };
      for (;;) {
        const space = match(SPACE);
        if (source[at] === '>' || source.startsWith('/>', at)) break;
        const key = match(NAME);
        if (!key || !space) fail(at >= source.length ? `<${name}> is never finished` : `<${name}> has a mistake in it`);
        match(SPACE);
        if (source[at] !== '=') fail(`${key} in <${name}> has no value`);
        at += 1;
        match(SPACE);
        const quote = source[at];
        if (quote !== '"' && quote !== "'") fail(`${key} in <${name}> needs quotes around its value`);
        at += 1;
        const from = at;
        const raw = until(quote, `${key} in <${name}>`);
        if (raw.includes('<')) fail(`${key} in <${name}> is never closed, or has a “<” that should be “&lt;”`, from);
        if (element.attributes.has(key)) fail(`<${name}> has ${key} twice`, from);
        element.attributes.set(key, decode(raw.replace(/[\t\r\n]+/g, ' '), from));
      }
      const parent = open.at(-1);
      if (parent) {
        parent.children.push(element);
        parent.content.push(element);
      } else root = element;
      if (source[at] === '/') at += 2;
      else {
        at += 1;
        open.push(element);
      }
    }
  }
  if (open.length > 0) return fail(`<${open[open.length - 1].name}> is never closed`);
  return root ?? fail('It’s empty');
}
