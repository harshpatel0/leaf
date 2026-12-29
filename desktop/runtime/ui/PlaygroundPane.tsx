import { RotateCcw } from 'lucide-react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { CARDKIT } from '@/external/format';
import { useColors } from '@/hooks/useColors';
import { useFontFamily } from '@/hooks/useFontFamily';
import { SurfaceFill } from '@/ui/Surface';

import { Chip } from '../../ui/parts/Chip';
import { IconButton } from '../../ui/parts/IconButton';
import { Plate } from '../../ui/parts/Plate';
import { Faint, Problem, Title } from '../../ui/parts/Words';

import { EXAMPLES } from './playground';
import { playWith, tinker, untinker, useRuntime } from './store';
import { XmlEditor } from './xml';

const GROUPS = [...new Set(EXAMPLES.map((example) => example.group))];

/** Everything this CardKit has, and the XML of the one that's showing. */
export function PlaygroundPane() {
  const play = useRuntime((state) => state.play);
  const colors = useColors();
  const fonts = useFontFamily();
  const example = EXAMPLES.find((one) => one.id === play?.id);
  return (
    <Plate style={styles.pane}>
      <ScrollView style={styles.list} contentContainerStyle={styles.under}>
        <Title>{`CardKit ${CARDKIT}`}</Title>
        {GROUPS.map((group) => (
          <View key={group} style={styles.group}>
            <Text style={[styles.heading, { color: colors.textMuted, fontFamily: fonts.semibold }]}>{group}</Text>
            <View style={styles.row}>
              {EXAMPLES.filter((one) => one.group === group).map((one) => <Chip key={one.id} label={one.name} on={one.id === play?.id} onPress={() => void playWith(one.id)} />)}
            </View>
          </View>
        ))}
      </ScrollView>
      {play && example ? (
        <View style={styles.tried}>
          <View style={styles.head}>
            <View style={styles.fill}>
              <Title>{example.name}</Title>
            </View>
            <IconButton Icon={RotateCcw} label="Put the example back" hinted onPress={untinker} />
          </View>
          <Faint>{example.takes}</Faint>
          {play.problem ? <Problem>{play.problem}</Problem> : null}
          <View style={styles.editor}>
            <SurfaceFill material="inset" borderRadius={18} />
            <XmlEditor value={play.xml} onChange={tinker} label="The example, in XML" />
          </View>
        </View>
      ) : null}
    </Plate>
  );
}

const styles = StyleSheet.create({
  pane: { width: 380 },
  list: { flex: 1, minHeight: 0 },
  under: { padding: 18, gap: 12 },
  group: { gap: 6 },
  heading: { fontSize: 13 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tried: { flex: 1, minHeight: 0, padding: 18, paddingTop: 6, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fill: { flex: 1, minWidth: 0 },
  editor: { flex: 1, minHeight: 0 },
});
