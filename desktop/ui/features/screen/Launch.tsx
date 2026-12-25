import { StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColors';
import { OnCardContext, PressableSurface } from '@/ui/Surface';

import { Faint, Title } from '../../parts/Words';

import { useFinding } from '.';
import { WAYS } from './ways';

/** A large button for each way to see your phone. */
export function Launch() {
  const { busy, kind } = useFinding();
  return (
    <View style={styles.all}>
      {WAYS.map(({ label, about, Icon, onPress }, i) => (
        <PressableSurface key={label} material="card" radius={26} disabled={busy} onPress={onPress} style={styles.way} accessibilityRole="button" accessibilityLabel={label}>
          <OnCardContext.Provider value>
            <Mark Icon={Icon} />
            <View style={styles.words}>
              <Title>{label}</Title>
              <Faint>{busy && (kind === 'desktop') === (i === 1) ? 'Opening…' : about}</Faint>
            </View>
          </OnCardContext.Provider>
        </PressableSurface>
      ))}
    </View>
  );
}

function Mark({ Icon }: { Icon: (typeof WAYS)[number]['Icon'] }) {
  return <Icon size={28} color={useColors().accentText} />;
}

const styles = StyleSheet.create({
  all: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  way: { flexGrow: 1, flexBasis: 220, minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingVertical: 14 },
  words: { flex: 1, gap: 2 },
});
