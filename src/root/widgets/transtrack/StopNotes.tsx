import { ThermometerSun, TriangleAlert } from 'lucide-react-native';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { describeWeather } from '@/root/widgets/weather/codes';
import { heatText } from '@/transtrack/describe';
import type { ServiceAlert, StopWeather } from '@/transtrack/feed';

/** The weather at a stop, and whether the heat slows its line's trains (which TransTrack knows; it says nothing about buses). */
export function WeatherLine({ weather, line, narrow }: { weather: StopWeather; line: string | null; narrow: boolean }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const slow = weather.effect === 'slower' || weather.effect === 'much_slower';
  const sky = describeWeather(weather.code, weather.day);
  const Icon = slow ? ThermometerSun : sky.Icon;
  const ink = slow ? colors.danger : colors.textMuted;
  // Half a row wide there's only room for the effect when there is one.
  const heat = narrow && !slow ? null : heatText(weather.effect, narrow ? null : line);
  return (
    <View style={styles.row}>
      <Icon size={14} color={ink} />
      <Text style={[styles.text, { color: ink, fontFamily: fonts.medium }]}>
        {[`${Math.round(weather.temp)}° ${sky.label}`, heat].filter(Boolean).join(' · ')}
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
