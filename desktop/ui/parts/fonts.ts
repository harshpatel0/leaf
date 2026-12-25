import { loadAsync } from 'expo-font';

import { FONT_WEIGHTS, type FontFamilyId } from '@/consts/fonts';

/** The phone builds every font in (app.json); here only the one in use is loaded, under the same names. */
const FILES: Record<FontFamilyId, () => Record<string, number>> = {
  jost: () => ({
    Jost_400Regular: require('@expo-google-fonts/jost/400Regular/Jost_400Regular.ttf'),
    Jost_500Medium: require('@expo-google-fonts/jost/500Medium/Jost_500Medium.ttf'),
    Jost_600SemiBold: require('@expo-google-fonts/jost/600SemiBold/Jost_600SemiBold.ttf'),
    Jost_700Bold: require('@expo-google-fonts/jost/700Bold/Jost_700Bold.ttf'),
    Jost_800ExtraBold: require('@expo-google-fonts/jost/800ExtraBold/Jost_800ExtraBold.ttf'),
  }),
  'space-grotesk': () => ({
    SpaceGrotesk_400Regular: require('@expo-google-fonts/space-grotesk/400Regular/SpaceGrotesk_400Regular.ttf'),
    SpaceGrotesk_500Medium: require('@expo-google-fonts/space-grotesk/500Medium/SpaceGrotesk_500Medium.ttf'),
    SpaceGrotesk_600SemiBold: require('@expo-google-fonts/space-grotesk/600SemiBold/SpaceGrotesk_600SemiBold.ttf'),
    SpaceGrotesk_700Bold: require('@expo-google-fonts/space-grotesk/700Bold/SpaceGrotesk_700Bold.ttf'),
  }),
  'glacial-indifference': () => ({
    'GlacialIndifference-Regular': require('../../../assets/fonts/GlacialIndifference-Regular.ttf'),
    'GlacialIndifference-Bold': require('../../../assets/fonts/GlacialIndifference-Bold.ttf'),
  }),
  'fira-code': () => ({
    FiraCode_400Regular: require('@expo-google-fonts/fira-code/400Regular/FiraCode_400Regular.ttf'),
    FiraCode_500Medium: require('@expo-google-fonts/fira-code/500Medium/FiraCode_500Medium.ttf'),
    FiraCode_600SemiBold: require('@expo-google-fonts/fira-code/600SemiBold/FiraCode_600SemiBold.ttf'),
    FiraCode_700Bold: require('@expo-google-fonts/fira-code/700Bold/FiraCode_700Bold.ttf'),
  }),
  'plus-jakarta-sans': () => ({
    PlusJakartaSans_400Regular: require('@expo-google-fonts/plus-jakarta-sans/400Regular/PlusJakartaSans_400Regular.ttf'),
    PlusJakartaSans_500Medium: require('@expo-google-fonts/plus-jakarta-sans/500Medium/PlusJakartaSans_500Medium.ttf'),
    PlusJakartaSans_600SemiBold: require('@expo-google-fonts/plus-jakarta-sans/600SemiBold/PlusJakartaSans_600SemiBold.ttf'),
    PlusJakartaSans_700Bold: require('@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf'),
    PlusJakartaSans_800ExtraBold: require('@expo-google-fonts/plus-jakarta-sans/800ExtraBold/PlusJakartaSans_800ExtraBold.ttf'),
  }),
  lexend: () => ({
    Lexend_400Regular: require('@expo-google-fonts/lexend/400Regular/Lexend_400Regular.ttf'),
    Lexend_500Medium: require('@expo-google-fonts/lexend/500Medium/Lexend_500Medium.ttf'),
    Lexend_600SemiBold: require('@expo-google-fonts/lexend/600SemiBold/Lexend_600SemiBold.ttf'),
    Lexend_700Bold: require('@expo-google-fonts/lexend/700Bold/Lexend_700Bold.ttf'),
    Lexend_800ExtraBold: require('@expo-google-fonts/lexend/800ExtraBold/Lexend_800ExtraBold.ttf'),
  }),
  'source-serif': () => ({
    SourceSerif4_400Regular: require('@expo-google-fonts/source-serif-4/400Regular/SourceSerif4_400Regular.ttf'),
    SourceSerif4_500Medium: require('@expo-google-fonts/source-serif-4/500Medium/SourceSerif4_500Medium.ttf'),
    SourceSerif4_600SemiBold: require('@expo-google-fonts/source-serif-4/600SemiBold/SourceSerif4_600SemiBold.ttf'),
    SourceSerif4_700Bold: require('@expo-google-fonts/source-serif-4/700Bold/SourceSerif4_700Bold.ttf'),
    SourceSerif4_800ExtraBold: require('@expo-google-fonts/source-serif-4/800ExtraBold/SourceSerif4_800ExtraBold.ttf'),
  }),
  'cascadia-code': () => ({
    CascadiaCode_400Regular: require('@expo-google-fonts/cascadia-code/400Regular/CascadiaCode_400Regular.ttf'),
    CascadiaCode_500Medium: require('@expo-google-fonts/cascadia-code/500Medium/CascadiaCode_500Medium.ttf'),
    CascadiaCode_600SemiBold: require('@expo-google-fonts/cascadia-code/600SemiBold/CascadiaCode_600SemiBold.ttf'),
    CascadiaCode_700Bold: require('@expo-google-fonts/cascadia-code/700Bold/CascadiaCode_700Bold.ttf'),
  }),
  'comic-neue': () => ({
    ComicNeue_400Regular: require('@expo-google-fonts/comic-neue/400Regular/ComicNeue_400Regular.ttf'),
    ComicNeue_700Bold: require('@expo-google-fonts/comic-neue/700Bold/ComicNeue_700Bold.ttf'),
  }),
};

/**
 * What draws a letter Leaf's fonts don't have (another alphabet, an emoji), and everything until they've loaded. Android falls back by
 * itself; a browser falls back to its default font, which is a serif, and on Linux is whatever happens to be installed.
 */
const SANS = 'system-ui, sans-serif, emoji';
const FALLBACK: Partial<Record<FontFamilyId, string>> = { 'fira-code': 'ui-monospace, monospace, emoji', 'cascadia-code': 'ui-monospace, monospace, emoji', 'source-serif': 'ui-serif, serif, emoji' };
for (const [family, weights] of Object.entries(FONT_WEIGHTS)) {
  const rest = FALLBACK[family as FontFamilyId] ?? SANS;
  for (const weight of Object.keys(weights) as (keyof typeof weights)[]) weights[weight] = `${weights[weight]}, ${rest}`;
}

export const loadFont = (family: FontFamilyId): Promise<void> => loadAsync(FILES[family]());
