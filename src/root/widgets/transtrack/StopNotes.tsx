import { ThermometerSun, TriangleAlert } from 'lucide-react-native';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { describeWeather } from '@/root/widgets/weather/codes';
import { heatText } from '@/transtrack/describe';
import type { ServiceAlert, StopWeather } from '@/transtrack/feed';
import { GAP } from '@/utils/gap';

/** The weather at a stop, and a warning when the heat may slow its line's trains. */
export function WeatherLine({ weather, line, narrow }: { weather: StopWeather; line: string | null; narrow: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const heat = heatText(weather.effect, narrow ? null : line);
  const sky = describeWeather(weather.code, weather.day);
  const Icon = heat ? ThermometerSun : sky.Icon;
  const ink = heat ? colors.danger : colors.textMuted;
  return (
    <View style={styles.row}>
      <Icon size={14} color={ink} />
      <Text style={[styles.text, { color: ink, fontFamily: fonts.medium }]}>
        {[`${Math.round(weather.temp)}° ${sky.label}`, heat].filter(Boolean).join(GAP)}
      </Text>
    </View>
  );
}

/** Transperth's service alerts, a line each; tap one to read it on their site. */
export function AlertLines({ alerts, short = false }: { alerts: ServiceAlert[]; short?: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return alerts.map((alert) => (
    <Pressable key={alert.title} disabled={!alert.url} style={styles.row} onPress={() => alert.url && void Linking.openURL(alert.url)}>
      <TriangleAlert size={14} color={colors.danger} />
      <Text style={[styles.text, { color: colors.text, fontFamily: fonts.medium }]} numberOfLines={short ? 1 : undefined}>
        {alert.title}
      </Text>
    </Pressable>
  ));
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  text: { flex: 1, fontSize: 12 },
});
