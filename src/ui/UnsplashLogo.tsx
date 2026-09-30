import Svg, { Path } from 'react-native-svg';

/** Unsplash's logo mark, for crediting photos from Unsplash. */
export function UnsplashLogo({ size = 16, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M7.5 6.75V0h9v6.75h-9zm9 3.75H24V24H0V10.5h7.5v6.75h9V10.5z" fill={color} />
    </Svg>
  );
}
