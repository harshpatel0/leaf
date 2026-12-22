import { useState } from 'react';

import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import { isCutouts } from '@/interface/metro/look';
import { useMetroStore, type TileColours } from '@/interface/metro/store';
import { OptionSheet } from '@/ui/OptionSheet';
import { Row } from '@/ui/Row';

const SIZES = [
  { value: 'small' as const, label: 'Small' },
  { value: 'medium' as const, label: 'Medium' },
];
const COLOURS: { value: TileColours; label: string }[] = [
  { value: 'accent', label: 'Accent' },
  { value: 'mixed', label: 'Mixed' },
];
const OPACITIES = [
  { value: '1', label: 'Solid' },
  { value: '0.85', label: 'Slightly see-through' },
  { value: '0.65', label: 'See-through' },
  { value: '0.4', label: 'Barely there' },
];

/** Settings → Metro. */
export function MetroSettings() {
  const metro = useMetroStore();
  const theme = useUiStore((state) => state.theme);
  const surfaceStyle = useUiStore((state) => state.surfaceStyle);
  const noPicture = useBackgroundStore((state) => state.source === 'none');
  const [sheet, setSheet] = useState<'size' | 'colours' | 'opacity' | null>(null);
  const close = () => setSheet(null);
  const cutouts = isCutouts(theme, surfaceStyle);
  const opacity = OPACITIES.reduce((best, o) => (Math.abs(+o.value - metro.tileOpacity) < Math.abs(+best.value - metro.tileOpacity) ? o : best));

  return (
    <>
      <Row variant="header" label="Metro" />
      {cutouts && noPicture ? (
        <Row
          variant="nav"
          label="Cutouts need a background"
          description="Tap to use your wallpaper"
          keywords="metro cutouts wallpaper"
          onPress={() => void useBackgroundStore.getState().switchToSystemWallpaper()}
        />
      ) : null}
      <Row
        variant="toggle"
        label="Live tiles"
        keywords="metro flip notifications"
        value={metro.liveTiles}
        onValueChange={(liveTiles) => metro.set({ liveTiles })}
      />
      <Row
        variant="toggle"
        label="Show messages on tiles"
        keywords="metro privacy notification content live tiles"
        value={metro.showContent}
        onValueChange={(showContent) => metro.set({ showContent })}
      />
      <Row
        variant="toggle"
        label="Six tiles across"
        keywords="metro columns grid size"
        value={metro.columns === 6}
        onValueChange={(more) => metro.set({ columns: more ? 6 : 4 })}
      />
      <Row
        variant="nav"
        label="Usual tile size"
        keywords="metro small medium wide large"
        value={SIZES.find((s) => s.value === metro.defaultSize)?.label}
        onPress={() => setSheet('size')}
      />
      {cutouts ? null : (
        <>
          <Row
            variant="nav"
            label="Tile colours"
            keywords="metro accent mixed colors"
            value={COLOURS.find((c) => c.value === metro.tileColours)?.label}
            onPress={() => setSheet('colours')}
          />
          <Row
            variant="nav"
            label="Tile transparency"
            keywords="metro opacity see-through"
            value={opacity.label}
            onPress={() => setSheet('opacity')}
          />
        </>
      )}
      <Row
        variant="toggle"
        label="Parallax"
        keywords="metro motion animation wallpaper"
        value={metro.parallax}
        onValueChange={(parallax) => metro.set({ parallax })}
      />

      <OptionSheet visible={sheet === 'size'} onClose={close} title="Usual tile size" options={SIZES} selected={metro.defaultSize} onSelect={(defaultSize) => metro.set({ defaultSize })} />
      <OptionSheet visible={sheet === 'colours'} onClose={close} title="Tile colours" options={COLOURS} selected={metro.tileColours} onSelect={(tileColours) => metro.set({ tileColours })} />
      <OptionSheet visible={sheet === 'opacity'} onClose={close} title="Tile transparency" options={OPACITIES} selected={opacity.value} onSelect={(value) => metro.set({ tileOpacity: +value })} />
    </>
  );
}
