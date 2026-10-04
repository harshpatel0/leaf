export type FontFamilyId = 'jost' | 'space-grotesk' | 'glacial-indifference' | 'fira-code' | 'plus-jakarta-sans' | 'lexend' | 'fraunces';

export interface FontWeights {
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
  fraunces: 'Fraunces',
};

export const FONT_FAMILY_ORDER: FontFamilyId[] = ['jost', 'space-grotesk', 'glacial-indifference', 'plus-jakarta-sans', 'lexend', 'fraunces', 'fira-code'];

export const FONT_WEIGHTS: Record<FontFamilyId, FontWeights> = {
  jost: {
    regular: 'Jost_400Regular',
    medium: 'Jost_500Medium',
    semibold: 'Jost_600SemiBold',
    bold: 'Jost_700Bold',
    heavy: 'Jost_800ExtraBold',
  },
  'space-grotesk': {
    regular: 'SpaceGrotesk_400Regular',
    medium: 'SpaceGrotesk_500Medium',
    semibold: 'SpaceGrotesk_600SemiBold',
    bold: 'SpaceGrotesk_700Bold',
    heavy: 'SpaceGrotesk_700Bold',
  },
  'glacial-indifference': {
    // Only ships Regular + Bold - medium/semibold fall back to those.
    regular: 'GlacialIndifference-Regular',
    medium: 'GlacialIndifference-Regular',
    semibold: 'GlacialIndifference-Bold',
    bold: 'GlacialIndifference-Bold',
    heavy: 'GlacialIndifference-Bold',
  },
  'fira-code': {
    // Monospace; stops at 700, so heavy uses Bold.
    regular: 'FiraCode_400Regular',
    medium: 'FiraCode_500Medium',
    semibold: 'FiraCode_600SemiBold',
    bold: 'FiraCode_700Bold',
    heavy: 'FiraCode_700Bold',
  },
  'plus-jakarta-sans': {
    regular: 'PlusJakartaSans_400Regular',
    medium: 'PlusJakartaSans_500Medium',
    semibold: 'PlusJakartaSans_600SemiBold',
    bold: 'PlusJakartaSans_700Bold',
    heavy: 'PlusJakartaSans_800ExtraBold',
  },
  lexend: {
    regular: 'Lexend_400Regular',
    medium: 'Lexend_500Medium',
    semibold: 'Lexend_600SemiBold',
    bold: 'Lexend_700Bold',
    heavy: 'Lexend_800ExtraBold',
  },
  fraunces: {
    regular: 'Fraunces_400Regular',
    medium: 'Fraunces_500Medium',
    semibold: 'Fraunces_600SemiBold',
    bold: 'Fraunces_700Bold',
    heavy: 'Fraunces_800ExtraBold',
  },
};
