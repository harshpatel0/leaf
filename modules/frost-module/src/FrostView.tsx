import { requireNativeView } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export interface FrostViewProps extends ViewProps {
  /** The background picture (file:// URI) to show a blurred slice of. */
  source: string | null;
  /** Show the picture itself instead of a blurred copy - a cutout onto it. */
  sharp?: boolean;
}

/**
 * This view's slice of a blurred copy of `source`, lined up with where the
 * picture sits full-screen behind it - frosted glass without a live blur.
 */
const FrostView: ComponentType<FrostViewProps> = requireNativeView('FrostModule');

export default FrostView;
