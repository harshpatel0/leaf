import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import type { WidgetType } from '@/data/rootStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { WIDGET_ORDER, WIDGETS } from '@/root/registry';
import { Sheet } from '@/ui/Sheet';
import { Surface } from '@/ui/Surface';
import { haptics } from '@/utils/haptics';

/** What each sleepable card runs on - why it might be worth putting to sleep. */
const RUNS_ON: Partial<Record<WidgetType, string>> = {
  commute: 'Live Transperth times, polled while it’s on screen',
  transtrack: 'Times from the TransTrack app, read while it’s on screen',
  traffic: 'Your location and live traffic',
  gps: 'Your location (and flights, if on)',
  weather: 'Forecast, and your location if it follows you',
  news: 'News feeds',
  stocks: 'Stock quotes',
  sports: 'Live scores',
  flight: 'Flight tracking',
};

/**
 * Settings → Switch idle cards off → Cards that sleep: which kinds of card go to sleep when you haven't used
 * them. Only cards that run on outside data or your location can sleep; each can be chosen on or off.
 */
export function SleepCardsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const sleepTypes = useUiStore((state) => state.sleepTypes);
  const eligible = WIDGET_ORDER.filter((type) => WIDGETS[type]?.polls === true);

  return (
    <Sheet visible={visible} onClose={onClose} title="Cards that sleep">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <Text style={[styles.intro, { color: colors.textFaint, fontFamily: fonts.regular }]}>
          A sleeping card stops asking for data and listening to your location until you open it (or the time you set to wake them).
          Choose the ones that should sleep when you haven’t used them; the rest stay awake.
        </Text>
        {eligible.map((type) => {
          const def = WIDGETS[type];
          const on = sleepTypes.includes(type);
          return (
            <Surface key={type} material="inset" radius={18} style={styles.row}>
              <def.Icon size={22} color={colors.text} />
              <View style={styles.text}>
                <Text style={[styles.name, { color: colors.text, fontFamily: fonts.semibold }]}>{def.name}</Text>
                <Text style={[styles.sub, { color: colors.textFaint, fontFamily: fonts.regular }]} numberOfLines={2}>
                  {RUNS_ON[type] ?? 'Runs on outside data'}
                </Text>
              </View>
              <Switch
                value={on}
                onValueChange={(next) => {
                  haptics.step();
                  useUiStore.getState().setSleeps(type, next);
                }}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={on ? colors.accentInk : colors.textMuted}
              />
            </Surface>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 8,
  },
  intro: {
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 4,
    paddingBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingLeft: 18,
    paddingRight: 12,
    paddingVertical: 12,
  },
  text: {
    flex: 1,
  },
  name: {
    fontSize: 16,
  },
  sub: {
    fontSize: 12,
  },
});
