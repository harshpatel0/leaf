import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';

import { usePrefs } from '../../link/prefs';
import { Button } from '../../parts/Button';
import { Faint, Problem, Title } from '../../parts/Words';

import { look, update, useUpdates } from '.';

/** In LeafDesk's settings. */
export function UpdatesChoice() {
  const on = usePrefs((state) => state.updates);
  const { state, found, percent, why } = useUpdates();
  return (
    <View style={styles.all}>
      <Title>Updates</Title>
      <Row
        variant="toggle"
        label="Look for updates"
        description="Once a day, from Leaf’s page on GitHub. Nothing is installed until you say so"
        value={on}
        onValueChange={(updates) => usePrefs.setState({ updates })}
      />
      {state === 'getting' ? (
        <Faint>{`Getting LeafDesk ${found?.version ?? ''}, ${percent}%. It opens again when it’s done.`}</Faint>
      ) : (
        <View style={styles.row}>
          {found ? <Button main label={found.able ? `Update to ${found.version}` : 'Open the website'} onPress={() => void update()} /> : null}
          <Button label="Look now" onPress={() => void look()} />
          {state === 'looking' ? <Faint>Looking</Faint> : state === 'newest' ? <Faint>You have the newest</Faint> : null}
        </View>
      )}
      {found && !found.able ? <Faint>{`LeafDesk ${found.version} is out, but this one can’t update itself. The website has what there is for your computer.`}</Faint> : null}
      {why ? <Problem>{why}</Problem> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
});
