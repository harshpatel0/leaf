import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { host } from '../link/host';
import { Button } from '../parts/Button';
import { Field } from '../parts/Field';
import { Problem } from '../parts/Words';

/** Opens one of the phone's apps on the desktop, by its name. */
export function OpenApp({ onOpened }: { onOpened?: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const go = () => {
    if (busy || !name.trim()) return;
    setBusy(true);
    setProblem(null);
    host
      .call('screen_app', { name })
      .then(() => {
        setName('');
        onOpened?.();
      }, (e: unknown) => setProblem(String(e)))
      .finally(() => setBusy(false));
  };
  return (
    <View style={styles.all}>
      <View style={styles.row}>
        <Field value={name} onChange={setName} onEnter={go} placeholder="An app’s name" label="App to open" width={220} select={[0, 0]} />
        <Button main label={busy ? 'Opening…' : 'Open'} onPress={go} />
      </View>
      {problem ? <Problem>{problem}</Problem> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 10, alignItems: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10 },
});
