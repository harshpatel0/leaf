import Svg, { Circle, G, Path } from 'react-native-svg';

/**
 * The moon as it looks now: the lit part in `lit`, the rest a faint disc. The dividing line
 * between light and dark is half an ellipse, from a thin sliver at the new moon, through a
 * straight edge at the quarters, to a full disc; waning phases are the same shape flipped.
 */
export function MoonIcon({ phase, size, lit, dark }: { phase: number; size: number; lit: string; dark: string }) {
  const r = size / 2;
  const waxing = phase <= 0.5;
  // Fold the waning half onto the waxing one, then flip it back when drawing.
  const p = waxing ? phase : 1 - phase;
  const cos = Math.cos(2 * Math.PI * p);
  const rx = Math.abs(cos) * r;
  // Right half of the limb, top to bottom; then the terminator back up: bulging right for a crescent, left for gibbous.
  const path = `M ${r} 0 A ${r} ${r} 0 0 1 ${r} ${size} A ${rx} ${r} 0 0 ${cos > 0 ? 0 : 1} ${r} 0 Z`;

  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Circle cx={r} cy={r} r={r - 0.5} fill={dark} />
      {/* Flip about the vertical centre line for the waning half. */}
      <G transform={waxing ? undefined : `translate(${size} 0) scale(-1 1)`}>
        <Path d={path} fill={lit} />
      </G>
    </Svg>
  );
}
