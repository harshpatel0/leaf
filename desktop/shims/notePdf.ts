import type { FontFamilyId } from '@/consts/fonts';
import { fileName } from '@/root/widgets/notes/fileName';
import { noteHtml, type PdfPalette } from '@/root/widgets/notes/noteHtml';
import { pdfFontCss, type PdfFont } from '@/root/widgets/notes/pdfFont';

import { savePdf } from './notes-export';

/** The same page the phone prints, printed here. */
export async function sharePdf(markdown: string, palette: PdfPalette, font: PdfFont, family: FontFamilyId) {
  return savePdf(fileName(markdown), noteHtml(markdown, palette, await pdfFontCss(font, family)));
}
