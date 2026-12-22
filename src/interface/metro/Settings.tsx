import { useState } from 'react';
import { Alert } from 'react-native';

import { useBackgroundStore } from '@/data/backgroundStore';
import { useUiStore } from '@/data/uiStore';
import { isCutouts } from '@/interface/metro/look';
import { useMetroStore, type TileColours } from '@/interface/metro/store';
import { OptionSheet } from '@/ui/OptionSheet';
import { Row } from '@/ui/Row';

const LAYOUTS = [
  { value: 'bento' as const, label: 'Bento', description: 'Big and small tiles that fit together' },
  { value: 'small' as const, label: 'Small tiles' },
  { value: 'medium' as const, label: 'Medium tiles' },
];
const PINNED = [
  { value: 'page' as const, label: 'On the page', description: 'Live tiles at the top' },
  { value: 'tray' as const, label: 'Swipe-up tray', description: 'Tucked away at the bottom, like Ratio' },
];
const DRAWERS = [
  { value: 'tap' as const, label: 'Tap to open', description: 'Like Ratio' },
  { value: 'open' as const, label: 'Always open', description: 'Like Windows Phone' },
];
const COLOURS: { value: TileColours; label: string; description?: string }[] = [
  { value: 'accent', label: 'Accent' },
  { value: 'mixed', label: 'Mixed', description: 'Each tile matches its icon' },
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
  const [sheet, setSheet] = useState<'layout' | 'pinned' | 'drawers' | 'colours' | 'opacity' | null>(null);
  const useDrawers = useUiStore((state) => state.useDrawers);
  const drawers = metro.drawersOpen ? 'open' : 'tap';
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
        description="Fits more, but everything is smaller"
        keywords="metro columns grid size"
        value={metro.columns === 6}
        onValueChange={(more) => metro.set({ columns: more ? 6 : 4 })}
      />
      <Row
        variant="nav"
        label="Tile layout"
        keywords="metro bento grid usual tile size small medium wide large"
        value={LAYOUTS.find((s) => s.value === metro.defaultSize)?.label}
        onPress={() => setSheet('layout')}
      />
      {Object.keys(metro.sizes).length > 0 ? (
        <Row
          variant="nav"
          label="Reset tile sizes"
          description="Forgets the sizes you've picked"
          keywords="metro bento auto size"
          onPress={() =>
            Alert.alert('Reset tile sizes?', 'Every tile goes back to the size Tile layout gives it.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Reset', style: 'destructive', onPress: metro.resetSizes },
            ])
          }
        />
      ) : null}
      {useDrawers ? (
        <>
          <Row
            variant="nav"
            label="Pinned apps"
            keywords="metro pinned tray swipe up drawer tuck ratio"
            value={PINNED.find((p) => p.value === metro.pinnedPlace)?.label}
            onPress={() => setSheet('pinned')}
          />
          <Row
            variant="nav"
            label="Drawers"
            keywords="metro drawers always open closed windows phone ratio"
            value={DRAWERS.find((d) => d.value === drawers)?.label}
            onPress={() => setSheet('drawers')}
          />
        </>
      ) : null}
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

      <OptionSheet visible={sheet === 'layout'} onClose={close} title="Tile layout" options={LAYOUTS} selected={metro.defaultSize} onSelect={(defaultSize) => metro.set({ defaultSize })} />
      <OptionSheet visible={sheet === 'pinned'} onClose={close} title="Pinned apps" options={PINNED} selected={metro.pinnedPlace} onSelect={(pinnedPlace) => metro.set({ pinnedPlace })} />
      <OptionSheet visible={sheet === 'drawers'} onClose={close} title="Drawers" options={DRAWERS} selected={drawers} onSelect={(value) => metro.set({ drawersOpen: value === 'open' })} />
      <OptionSheet visible={sheet === 'colours'} onClose={close} title="Tile colours" options={COLOURS} selected={metro.tileColours} onSelect={(tileColours) => metro.set({ tileColours })} />
      <OptionSheet visible={sheet === 'opacity'} onClose={close} title="Tile transparency" options={OPACITIES} selected={opacity.value} onSelect={(value) => metro.set({ tileOpacity: +value })} />
    </>
  );
}
