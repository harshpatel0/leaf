import Svg, { Path } from 'react-native-svg';

/**
 * A top-down airliner, centred and symmetric so it turns cleanly about its
 * middle: swept wings, tailplane, rounded nose. `heading` is degrees clockwise
 * from north (0 points up, 90 right), like an aircraft's track.
 */
const PLANE =
  'M12 1.8c.95 0 1.6.95 1.6 2.1v5.2l7.9 4.6v2.2l-7.9-2.4v5.1l2.4 1.8v1.7L12 21l-4 1.1v-1.7l2.4-1.8v-5.1l-7.9 2.4v-2.2l7.9-4.6V3.9c0-1.15.65-2.1 1.6-2.1z';

export function PlaneGlyph({
  size = 22,
  color,
  heading = 0,
  outline,
}: {
  size?: number;
  color: string;
  heading?: number;
  /** A thin edge in this colour, so it stands out on a busy background (a map). */
  outline?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={{ transform: [{ rotate: `${heading}deg` }] }}>
      <Path
        d={PLANE}
        fill={color}
        stroke={outline}
        strokeWidth={outline ? 1.2 : 0}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
