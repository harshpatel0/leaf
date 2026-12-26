import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { ChangeKind, Release } from '@/consts/changelog';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';

const KIND_LABEL: Record<ChangeKind, string> = { new: 'NEW', improved: 'BETTER', fixed: 'FIXED', removed: 'GONE' };

/** What changed in each version, newest first. LeafDesk has one too. */
export function ReleaseList({ releases, current }: { releases: Release[]; /** The version you have. */ current: string | null }) {
  const colors = useColors();
  const fonts = useFontFamily();
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
      {releases.map((release) => (
        <View key={release.version} style={styles.release}>
          <View style={styles.versionRow}>
            <Text style={[styles.version, { color: colors.text, fontFamily: fonts.heavy }]}>{release.version}</Text>
            {release.version === current ? (
              <Text style={[styles.current, { color: colors.accentInk, backgroundColor: colors.accent, fontFamily: fonts.bold }]}>
                YOU HAVE THIS
              </Text>
            ) : null}
            <Text style={[styles.date, { color: colors.textFaint, fontFamily: fonts.regular }]}>{release.date}</Text>
          </View>
          {release.changes.map((change) => (
            <View key={change.text} style={styles.change}>
              <Text
                style={[
                  styles.kind,
                  { color: change.kind === 'new' ? colors.accentText : change.kind === 'removed' ? colors.danger : colors.textFaint, fontFamily: fonts.bold },
                ]}
              >
                {KIND_LABEL[change.kind]}
              </Text>
              <Text style={[styles.text, { color: colors.text, fontFamily: fonts.regular }]}>{change.text}</Text>
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    gap: 22,
  },
  release: {
    gap: 10,
  },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  version: {
    fontSize: 24,
    letterSpacing: -0.4,
  },
  current: {
    fontSize: 10,
    letterSpacing: 0.6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
  },
  date: {
    marginLeft: 'auto',
    fontSize: 12,
  },
  change: {
    flexDirection: 'row',
    gap: 12,
  },
  kind: {
    width: 50,
    fontSize: 10,
    letterSpacing: 0.6,
    paddingTop: 4,
  },
  text: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
});
