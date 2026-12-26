import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';

import { fileName } from '@/root/widgets/notes/fileName';
import { noteHtml, type PdfPalette } from '@/root/widgets/notes/noteHtml';
import { pdfFontCss, type PdfFont } from '@/root/widgets/notes/pdfFont';
import type { FontFamilyId } from '@/consts/fonts';

/** Makes the note a PDF and opens the system share sheet with it. Resolves with why not when it can't. */
export async function sharePdf(markdown: string, palette: PdfPalette, font: PdfFont, family: FontFamilyId): Promise<{ ok: true; where?: string } | { ok: false; reason: string | null }> {
  try {
    if (!(await Sharing.isAvailableAsync())) return { ok: false, reason: 'Sharing isn’t available on this phone' };
    // A4 at 72 PPI.
    const printed = await Print.printToFileAsync({ html: noteHtml(markdown, palette, await pdfFontCss(font, family)), width: 595, height: 842 });
    let uri = printed.uri;
    // Named after the note, so the receiving app shows something better than a random file name.
    try {
      const named = new File(Paths.cache, `${fileName(markdown)}.pdf`);
      if (named.exists) named.delete();
      await new File(printed.uri).copy(named);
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
