import { Image } from 'expo-image';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useInstalledAppsStore } from '@/data/installedAppsStore';
import { useUiStore } from '@/data/uiStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { Sheet } from '@/ui/Sheet';
import { PressableSurface } from '@/ui/Surface';

/** Apps kept off the Live card (hidden by long-pressing their live card), each with Show again. */
export function LiveHiddenSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const hidden = useUiStore((state) => state.liveHiddenPackages);
  const unhide = useUiStore((state) => state.unhideFromLive);
  const apps = useInstalledAppsStore((state) => state.apps);
  const colors = useColors();
  const fonts = useFontFamily();

  return (
    <Sheet visible={visible} onClose={onClose} title="Hidden from Live">
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        {hidden.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textFaint, fontFamily: fonts.regular }]}>
            Nothing hidden. Long-press a live card on Root to stop that app showing there.
          </Text>
        ) : (
          hidden.map((pkg) => {
            const app = apps.find((a) => a.packageName === pkg);
            return (
              <View key={pkg} style={styles.row}>
                {app?.iconUri ? (
                  <Image source={{ uri: app.iconUri }} style={styles.icon} contentFit="contain" transition={0} />
                ) : (
                  <View style={styles.icon} />
                )}
                <Text style={[styles.label, { color: colors.text, fontFamily: fonts.regular }]} numberOfLines={1}>
                  {app?.label ?? pkg}
                </Text>
                <PressableSurface material="inset" radius={17} onPress={() => unhide(pkg)} style={styles.button}>
                  <Text style={[styles.buttonLabel, { color: colors.text, fontFamily: fonts.medium }]}>Show again</Text>
                </PressableSurface>
              </View>
            );
          })
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  empty: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    paddingVertical: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 9,
  },
  icon: {
    width: 34,
    height: 34,
  },
  label: {
    flex: 1,
    fontSize: 15,
  },
  button: {
    height: 34,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  buttonLabel: {
    fontSize: 13,
  },
});
