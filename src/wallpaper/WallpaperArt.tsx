import { forwardRef } from 'react';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { H, W, type Wallpaper } from '@/wallpaper/generate';

/** A generated wallpaper, drawn as vectors that stretch to whatever size it's given. */
export const WallpaperArt = forwardRef<Svg, { art: Wallpaper; width?: number | string; height?: number | string }>(function WallpaperArt(
  { art, width = '100%', height = '100%' },
  ref,
) {
  return (
    <Svg ref={ref} width={width} height={height} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
      <Defs>
        {art.grads.map((g) => (
          <RadialGradient key={g.id} id={g.id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={g.color} stopOpacity={1} />
            <Stop offset="1" stopColor={g.color} stopOpacity={0} />
          </RadialGradient>
        ))}
      </Defs>
      <Rect x={0} y={0} width={W} height={H} fill={art.bg} />
      {art.shapes.map((s, i) =>
        s.k === 'circle' ? (
          <Circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={s.fill} opacity={s.op} />
        ) : (
          <Path key={i} d={s.d} fill={s.fill ?? 'none'} stroke={s.stroke} strokeWidth={s.sw} strokeLinecap="round" opacity={s.op} />
        ),
      )}
    </Svg>
  );
});
