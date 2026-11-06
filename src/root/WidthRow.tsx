import { Text, useWindowDimensions } from 'react-native';

import { useRootStore, type RootCard } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { halfWidgetDp, usePairStore } from '@/root/halfPairs';
import { supportsHalf } from '@/root/halfSupport';
import { SettingRow, SmallButton } from '@/root/settingsParts';

/**
 * Full or Half width (widgets with a half layout only), and - when it shares its row - a button to swap
 * sides with its neighbour. Half widgets pair up in Root: two in a row share it.
 */
export function WidthRow({ card, update }: { card: RootCard; update: (patch: Record<string, unknown>) => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const { width: screenWidth } = useWindowDimensions();
  const partnerId = usePairStore((state) => state.partner[card.id]);
  const half = card.data.half === true;
  const fits = supportsHalf(card, halfWidgetDp(screenWidth));
  const label = (selected: boolean, text: string) => (
    <Text style={{ fontSize: 13, color: selected ? colors.accentInk : colors.text, fontFamily: fonts.medium }}>{text}</Text>
  );
  // Only widgets designed for it offer Half (see WidgetDefinition.half).
  if (!fits && !half) return null;
  return (
    <>
      <SettingRow label="Width">
        <SmallButton selected={!half} onPress={() => update({ half: false })}>
          {label(!half, 'Full')}
        </SmallButton>
        <SmallButton selected={half} onPress={() => update({ half: true })}>
          {label(half, 'Half')}
        </SmallButton>
      </SettingRow>
      {partnerId ? (
        <SettingRow label="Side by side">
          <SmallButton onPress={() => useRootStore.getState().swapCards(card.id, partnerId)}>{label(false, 'Swap sides')}</SmallButton>
        </SettingRow>
      ) : null}
    </>
  );
}
