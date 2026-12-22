export type FontFamilyId = 'jost' | 'space-grotesk' | 'glacial-indifference' | 'fira-code' | 'plus-jakarta-sans' | 'lexend' | 'source-serif' | 'cascadia-code' | 'comic-neue' | 'open-sans';

export interface FontWeights {
  /** 300 - Metro's headings. Falls back to regular where the family has none. */
  light: string;
  regular: string;
  medium: string;
  semibold: string;
  bold: string;
  /** 800 - Ratio's drawer names. Falls back to bold where the family stops at 700. */
  heavy: string;
}

export const FONT_FAMILY_LABEL: Record<FontFamilyId, string> = {
  jost: 'Jost',
  'space-grotesk': 'Space Grotesk',
  'glacial-indifference': 'Glacial Indifference',
  'fira-code': 'Fira Code',
  'plus-jakarta-sans': 'Plus Jakarta Sans',
  lexend: 'Lexend',
  'source-serif': 'Source Serif 4',
  'cascadia-code': 'Cascadia Code',
  'comic-neue': 'Comic Neue',
  'open-sans': 'Open Sans',
};

export const FONT_FAMILY_ORDER: FontFamilyId[] = ['jost', 'space-grotesk', 'glacial-indifference', 'plus-jakarta-sans', 'lexend', 'open-sans', 'source-serif', 'fira-code', 'cascadia-code', 'comic-neue'];

export const FONT_WEIGHTS: Record<FontFamilyId, FontWeights> = {
  jost: {
    light: 'Jost_300Light',
    regular: 'Jost_400Regular',
    medium: 'Jost_500Medium',
    semibold: 'Jost_600SemiBold',
    bold: 'Jost_700Bold',
    heavy: 'Jost_800ExtraBold',
  },
  'space-grotesk': {
    light: 'SpaceGrotesk_300Light',
    regular: 'SpaceGrotesk_400Regular',
    medium: 'SpaceGrotesk_500Medium',
    semibold: 'SpaceGrotesk_600SemiBold',
    bold: 'SpaceGrotesk_700Bold',
    heavy: 'SpaceGrotesk_700Bold',
  },
  'glacial-indifference': {
    // Only ships Regular + Bold - medium/semibold fall back to those.
    light: 'GlacialIndifference-Regular',
    regular: 'GlacialIndifference-Regular',
    medium: 'GlacialIndifference-Regular',
    semibold: 'GlacialIndifference-Bold',
    bold: 'GlacialIndifference-Bold',
    heavy: 'GlacialIndifference-Bold',
  },
  'fira-code': {
    // Monospace; stops at 700, so heavy uses Bold.
    light: 'FiraCode_300Light',
    regular: 'FiraCode_400Regular',
    medium: 'FiraCode_500Medium',
    semibold: 'FiraCode_600SemiBold',
    bold: 'FiraCode_700Bold',
    heavy: 'FiraCode_700Bold',
  },
  'plus-jakarta-sans': {
    light: 'PlusJakartaSans_300Light',
    regular: 'PlusJakartaSans_400Regular',
    medium: 'PlusJakartaSans_500Medium',
    semibold: 'PlusJakartaSans_600SemiBold',
    bold: 'PlusJakartaSans_700Bold',
    heavy: 'PlusJakartaSans_800ExtraBold',
  },
  lexend: {
    light: 'Lexend_300Light',
    regular: 'Lexend_400Regular',
    medium: 'Lexend_500Medium',
    semibold: 'Lexend_600SemiBold',
    bold: 'Lexend_700Bold',
    heavy: 'Lexend_800ExtraBold',
  },
  'source-serif': {
    light: 'SourceSerif4_300Light',
    regular: 'SourceSerif4_400Regular',
    medium: 'SourceSerif4_500Medium',
    semibold: 'SourceSerif4_600SemiBold',
    bold: 'SourceSerif4_700Bold',
    heavy: 'SourceSerif4_800ExtraBold',
  },
  'cascadia-code': {
    // Monospace; stops at 700, so heavy uses Bold.
    light: 'CascadiaCode_300Light',
    regular: 'CascadiaCode_400Regular',
    medium: 'CascadiaCode_500Medium',
    semibold: 'CascadiaCode_600SemiBold',
    bold: 'CascadiaCode_700Bold',
    heavy: 'CascadiaCode_700Bold',
  },
  'comic-neue': {
    // An open (OFL) take on Comic Sans. Regular + Bold used: medium falls back to Regular, the rest to Bold.
    light: 'ComicNeue_300Light',
    regular: 'ComicNeue_400Regular',
    medium: 'ComicNeue_400Regular',
    semibold: 'ComicNeue_700Bold',
    bold: 'ComicNeue_700Bold',
    heavy: 'ComicNeue_700Bold',
  },
  'open-sans': {
    light: 'OpenSans_300Light',
    regular: 'OpenSans_400Regular',
    medium: 'OpenSans_500Medium',
    semibold: 'OpenSans_600SemiBold',
    bold: 'OpenSans_700Bold',
    heavy: 'OpenSans_800ExtraBold',
  },
};
