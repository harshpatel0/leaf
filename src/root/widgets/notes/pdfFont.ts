import { FONT_FAMILY_LABEL, type FontFamilyId } from '@/consts/fonts';
import { fontBytes, ROBOTO, type FontFace } from '@/root/widgets/notes/fontFile';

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
  /** @font-face rules. */
  faces: string;
  /** The `font-family` value for the page. */
  family: string;
  /** The `font-family` value for `code`. */
  code: string;
}

function toBase64(bytes: Uint8Array): string {
  let out = '';
  // In slices, so the argument list for fromCharCode stays small.
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

async function faceFor(name: string, { module, weight, italic }: FontFace): Promise<string> {
  const bytes = await fontBytes(module);
  return `@font-face { font-family: '${name}'; font-weight: ${weight}; font-style: ${italic ? 'italic' : 'normal'}; src: url(data:font/ttf;base64,${toBase64(bytes)}) format('truetype'); }`;
}

/** No phone or computer can be counted on to have it. */
const CODE: FontFace = { weight: 400, module: require('@expo-google-fonts/roboto-mono/400Regular/RobotoMono_400Regular.ttf') };

/** The label to show for a choice: "Your font, Jost" / "Roboto". */
export const pdfFontLabel = (font: PdfFont, family: FontFamilyId) => (font === 'roboto' ? 'Roboto' : `Your font, ${FONT_FAMILY_LABEL[family]}`);

/** The CSS for the chosen font; falls back to the system's Roboto if a font can't be read. */
export async function pdfFontCss(font: PdfFont, family: FontFamilyId): Promise<PdfFontCss> {
  const facesOf = (name: string, faces: FontFace[]) => Promise.all(faces.map((face) => faceFor(name, face)));
  const roboto = "'Roboto', 'Helvetica Neue', Arial, sans-serif";
  try {
    const files = FILES[family];
    const own = font === 'app';
    const mono = own && (family === 'fira-code' || family === 'cascadia-code');
    const faces = await Promise.all([
      own ? facesOf('LeafNote', [{ module: files.regular, weight: 400 }, { module: files.bold, weight: 700 }]) : facesOf('Roboto', ROBOTO),
      mono ? [] : facesOf('LeafCode', [CODE]),
    ]);
    return { faces: faces.flat().join('\n'), family: own ? "'LeafNote', 'Roboto', sans-serif" : roboto, code: mono ? "'LeafNote', monospace" : "'LeafCode', monospace" };
  } catch {
    return { faces: '', family: roboto, code: 'monospace' };
  }
}
