import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

import { FONT_FAMILY_LABEL, type FontFamilyId } from '@/consts/fonts';

/**
 * The PDF is drawn by Android's WebView, which can't see the fonts Leaf has built in - so the chosen one is
 * handed over inside the page (base64 in an @font-face). Regular and bold are enough for a document.
 */
const FILES: Record<FontFamilyId, { regular: number; bold: number }> = {
  jost: {
    regular: require('@expo-google-fonts/jost/400Regular/Jost_400Regular.ttf'),
    bold: require('@expo-google-fonts/jost/700Bold/Jost_700Bold.ttf'),
  },
  'space-grotesk': {
    regular: require('@expo-google-fonts/space-grotesk/400Regular/SpaceGrotesk_400Regular.ttf'),
    bold: require('@expo-google-fonts/space-grotesk/700Bold/SpaceGrotesk_700Bold.ttf'),
  },
  'glacial-indifference': {
    regular: require('../../../../assets/fonts/GlacialIndifference-Regular.ttf'),
    bold: require('../../../../assets/fonts/GlacialIndifference-Bold.ttf'),
  },
  'fira-code': {
    regular: require('@expo-google-fonts/fira-code/400Regular/FiraCode_400Regular.ttf'),
    bold: require('@expo-google-fonts/fira-code/700Bold/FiraCode_700Bold.ttf'),
  },
  'plus-jakarta-sans': {
    regular: require('@expo-google-fonts/plus-jakarta-sans/400Regular/PlusJakartaSans_400Regular.ttf'),
    bold: require('@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf'),
  },
  lexend: {
    regular: require('@expo-google-fonts/lexend/400Regular/Lexend_400Regular.ttf'),
    bold: require('@expo-google-fonts/lexend/700Bold/Lexend_700Bold.ttf'),
  },
  'open-sans': {
    regular: require('@expo-google-fonts/open-sans/400Regular/OpenSans_400Regular.ttf'),
    bold: require('@expo-google-fonts/open-sans/700Bold/OpenSans_700Bold.ttf'),
  },
  'source-serif': {
    regular: require('@expo-google-fonts/source-serif-4/400Regular/SourceSerif4_400Regular.ttf'),
    bold: require('@expo-google-fonts/source-serif-4/700Bold/SourceSerif4_700Bold.ttf'),
  },
  'cascadia-code': {
    regular: require('@expo-google-fonts/cascadia-code/400Regular/CascadiaCode_400Regular.ttf'),
    bold: require('@expo-google-fonts/cascadia-code/700Bold/CascadiaCode_700Bold.ttf'),
  },
  'comic-neue': {
    regular: require('@expo-google-fonts/comic-neue/400Regular/ComicNeue_400Regular.ttf'),
    bold: require('@expo-google-fonts/comic-neue/700Bold/ComicNeue_700Bold.ttf'),
  },
};

/** Which font the PDF is set in: the one Leaf is using, or Roboto (Android's own - always there). */
export type PdfFont = 'app' | 'roboto';

export interface PdfFontCss {
  /** @font-face rules (empty for Roboto). */
  faces: string;
  /** The `font-family` value for the page. */
  family: string;
  /** Monospace families stay as written for code; this is the fallback for `code`. */
  mono: boolean;
}

function toBase64(bytes: Uint8Array): string {
  let out = '';
  // In slices, so the argument list for fromCharCode stays small.
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

async function faceFor(name: string, module: number, weight: number): Promise<string> {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error('Font file not found');
  const bytes = new Uint8Array(await new File(asset.localUri).arrayBuffer());
  return `@font-face { font-family: '${name}'; font-weight: ${weight}; src: url(data:font/ttf;base64,${toBase64(bytes)}) format('truetype'); }`;
}

/** The label to show for a choice: "Your font · Jost" / "Roboto". */
export const pdfFontLabel = (font: PdfFont, family: FontFamilyId) => (font === 'roboto' ? 'Roboto' : `Your font · ${FONT_FAMILY_LABEL[family]}`);

/** The CSS for the chosen font; falls back to Roboto if the app's font can't be read. */
export async function pdfFontCss(font: PdfFont, family: FontFamilyId): Promise<PdfFontCss> {
  const roboto: PdfFontCss = { faces: '', family: "'Roboto', 'Helvetica Neue', Arial, sans-serif", mono: false };
  if (font === 'roboto') return roboto;
  try {
    const files = FILES[family];
    const name = 'LeafNote';
    const faces = [await faceFor(name, files.regular, 400), await faceFor(name, files.bold, 700)].join('\n');
    return { faces, family: `'${name}', 'Roboto', sans-serif`, mono: family === 'fira-code' || family === 'cascadia-code' };
  } catch {
    return roboto;
  }
}
