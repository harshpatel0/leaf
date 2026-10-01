import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';

import { blockOf, inlineSpans, plainTitle } from '@/root/widgets/notes/markdown';

/** The two colours of Leaf's accent surfaces: what fills a pill / checkbox, and the ink written on it. */
export interface PdfPalette {
  accent: string;
  accentInk: string;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A line's text as HTML: bold / italic / strike / code / links, syntax dropped. */
function inlineHtml(body: string): string {
  const spans = inlineSpans(body);
  let out = '';
  for (let i = 0; i < spans.length; i += 1) {
    const span = spans[i];
    if (span.marker) continue;
    const text = escapeHtml(span.text);
    switch (span.style) {
      case 'bold':
        out += `<strong>${text}</strong>`;
        break;
      case 'italic':
        out += `<em>${text}</em>`;
        break;
      case 'strike':
        out += `<del>${text}</del>`;
        break;
      case 'code':
        out += `<code>${text}</code>`;
        break;
      case 'link': {
        // The marker after the label is "](url)".
        const close = spans[i + 1]?.marker ? spans[i + 1].text : '';
        const url = /^\]\((.*)\)$/.exec(close)?.[1] ?? '';
        out += url ? `<a href="${escapeHtml(url)}">${text}</a>` : text;
        break;
      }
      default:
        out += text;
    }
  }
  return out;
}

/** The note's Markdown as the body of the page. */
function bodyHtml(markdown: string): string {
  const out: string[] = [];
  let open: 'ul' | 'ol' | 'quote' | null = null;
  const close = () => {
    if (open === 'ul') out.push('</ul>');
    else if (open === 'ol') out.push('</ol>');
    else if (open === 'quote') out.push('</blockquote>');
    open = null;
  };
  const start = (kind: 'ul' | 'ol' | 'quote') => {
    if (open === kind) return;
    close();
    out.push(kind === 'ul' ? '<ul>' : kind === 'ol' ? '<ol>' : '<blockquote>');
    open = kind;
  };
  for (const line of markdown.split('\n')) {
    if (!line.trim()) {
      close();
      out.push('<div class="gap"></div>');
      continue;
    }
    const block = blockOf(line);
    const body = inlineHtml(line.slice(block.prefix));
    switch (block.kind) {
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6':
        close();
        out.push(`<${block.kind}>${body}</${block.kind}>`);
        break;
      case 'bullet':
        start('ul');
        out.push(`<li>${body}</li>`);
        break;
      case 'number':
        start('ol');
        out.push(`<li>${body}</li>`);
        break;
      case 'todo':
      case 'done':
        start('ul');
        out.push(`<li class="task${block.kind === 'done' ? ' done' : ''}"><span class="box">${block.kind === 'done' ? '✓' : ''}</span><span>${body}</span></li>`);
        break;
      case 'quote':
        start('quote');
        out.push(`<p>${body}</p>`);
        break;
      default:
        close();
        out.push(`<p>${body}</p>`);
    }
  }
  close();
  return out.join('\n');
}

/**
 * The page, in Leaf's design language: big heavy headings, a lime pill and soft grey insets, quotes with an
 * accent bar, rounded checkboxes - on paper (white), so it prints and reads anywhere.
 */
export function noteHtml(markdown: string, palette: PdfPalette, now: number): string {
  const { accent, accentInk } = palette;
  const date = new Date(now).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  @page { margin: 34px 38px 40px; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Roboto', 'Helvetica Neue', Arial, sans-serif; color: #111; font-size: 13.5px; line-height: 1.62; }
  .top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; }
  .pill { background: ${accent}; color: ${accentInk}; font-weight: 800; font-size: 11px; letter-spacing: 0.7px; padding: 5px 13px; border-radius: 999px; }
  .stamp { color: #8c8c88; font-size: 10.5px; letter-spacing: 0.6px; text-transform: uppercase; font-weight: 500; }
  h1, h2, h3, h4, h5, h6 { margin: 20px 0 8px; line-height: 1.2; font-weight: 900; letter-spacing: -0.3px; }
  h1 { font-size: 30px; margin-top: 4px; letter-spacing: -0.6px; }
  h2 { font-size: 24px; }
  h3 { font-size: 19.5px; }
  h4 { font-size: 16.5px; }
  h5 { font-size: 14.5px; }
  h6 { font-size: 11.5px; text-transform: uppercase; letter-spacing: 1px; color: #77776f; font-weight: 800; }
  p { margin: 0 0 4px; }
  .gap { height: 8px; }
  strong { font-weight: 800; }
  del { color: #8c8c88; }
  code { font-family: 'Roboto Mono', monospace; font-size: 12px; background: #f1f1ed; border-radius: 6px; padding: 1px 6px; }
  a { color: #111; text-decoration: none; border-bottom: 2px solid ${accent}; }
  ul, ol { margin: 4px 0 8px; padding-left: 0; list-style: none; counter-reset: item; }
  ul > li, ol > li { position: relative; padding-left: 22px; margin: 3px 0; }
  ul > li::before { content: ''; position: absolute; left: 4px; top: 0.62em; width: 7px; height: 7px; border-radius: 50%; background: ${accent}; }
  ol > li { counter-increment: item; }
  ol > li::before { content: counter(item); position: absolute; left: 0; top: 0.1em; min-width: 16px; height: 17px; border-radius: 9px; background: ${accent}; color: ${accentInk}; font-size: 10px; font-weight: 800; line-height: 17px; text-align: center; }
  li.task { padding-left: 28px; }
  li.task::before { display: none; }
  li.task .box { position: absolute; left: 0; top: 0.2em; width: 17px; height: 17px; border-radius: 6px; border: 1.8px solid #b9b9b3; font-size: 11px; font-weight: 900; line-height: 14px; text-align: center; color: ${accentInk}; }
  li.task.done .box { background: ${accent}; border-color: ${accent}; }
  li.task.done span:last-child { color: #8c8c88; text-decoration: line-through; }
  blockquote { margin: 8px 0; padding: 8px 14px; background: #f6f6f2; border-left: 4px solid ${accent}; border-radius: 0 14px 14px 0; color: #4d4d48; font-style: italic; }
  blockquote p { margin: 0; }
  .foot { margin-top: 30px; padding-top: 10px; border-top: 1px solid #ececE8; display: flex; justify-content: space-between; color: #a3a39d; font-size: 10px; letter-spacing: 0.4px; }
</style></head>
<body>
  <div class="top"><span class="pill">LEAF</span><span class="stamp">Note · ${escapeHtml(date)}</span></div>
  ${bodyHtml(markdown)}
  <div class="foot"><span>Made with Leaf</span><span>${escapeHtml(date)}</span></div>
</body></html>`;
}

/** Makes the note a PDF and opens the system share sheet with it. Resolves with why not when it can't. */
export async function sharePdf(markdown: string, palette: PdfPalette): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    if (!(await Sharing.isAvailableAsync())) return { ok: false, reason: 'Sharing isn’t available on this phone' };
    // A4 at 72 PPI.
    const printed = await Print.printToFileAsync({ html: noteHtml(markdown, palette, Date.now()), width: 595, height: 842 });
    let uri = printed.uri;
    // Named after the note, so the receiving app shows something better than a random file name.
    try {
      const named = new File(Paths.cache, `${plainTitle(markdown, 'Note').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'Note'}.pdf`);
      if (named.exists) named.delete();
      new File(printed.uri).copy(named);
      uri = named.uri;
    } catch {
      // The random name still shares fine.
    }
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Share note as PDF', UTI: 'com.adobe.pdf' });
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'Couldn’t make the PDF' };
  }
}
