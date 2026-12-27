import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { lookAgain, useGuard } from './link/guard';
import { host } from './link/host';
import { Button } from './parts/Button';
import { Field } from './parts/Field';
import { Faint, Problem, Title } from './parts/Words';

/** What has to be typed. The Rust side checks it (src-tauri/src/secrets.rs). */
const ACCEPT = 'I accept the risks';

/** Keeping LeafDesk's keys in a plain file. It isn't recommended to anyone, so it says what could happen, and has to be meant. */
export function LeaveKeychain({ onDone, fresh = false }: { onDone: () => void; /** The keys there were can't be read, so there'll be new ones. */ fresh?: boolean }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  if (!open) return <Button label="Keep keys without protection…" onPress={() => setOpen(true)} />;
  const accept = () => host.call('leave_keychain', { accepted: typed }).then(onDone, (e: unknown) => setProblem(String(e)));
  return (
    <View style={styles.all}>
      <Title>This isn’t recommended</Title>
      <Faint>LeafDesk’s keys would be in a plain file on this computer, with nothing guarding them. Any program you run, anyone who gets to your files, and any backup of them could copy the keys. With those, someone could:</Faint>
      <Faint>{`•  pretend to be this computer to your phone, and see your cards, notes and notifications, and your photos and files if you’ve always allowed them\n•  read what LeafDesk has kept of your phone\n•  use your keys for outside services, from Leaf’s Connections${host.windows ? '\n•  take off LeafDesk’s Windows Hello locks' : ''}`}</Faint>
      {fresh ? <Faint>You’ll also need to pair your phone again, since the key it knows can’t be read.</Faint> : null}
      <Faint>{`If you still want this, type “${ACCEPT}”.`}</Faint>
      <Field width={320} value={typed} onChange={setTyped} onEnter={() => void accept()} label={`Type ${ACCEPT}`} placeholder={ACCEPT} />
      {problem ? <Problem>{problem}</Problem> : null}
      <View style={styles.buttons}>
        <Button main label="Cancel" onPress={() => setOpen(false)} />
        {typed.trim() === ACCEPT ? <Button label="Keep them in a plain file" onPress={() => void accept()} /> : null}
      </View>
    </View>
  );
}

/** In LeafDesk's settings. */
export function KeyStorage() {
  const { unprotected } = useGuard();
  const [problem, setProblem] = useState<string | null>(null);
  const goBack = () => host.call('use_keychain').then(lookAgain, (e: unknown) => setProblem(String(e)));
  return (
    <View style={styles.all}>
      <Title>LeafDesk’s keys</Title>
      {unprotected ? (
        <>
          <Problem>They’re in a plain file, without protection. You accepted the risks of that.</Problem>
          <Button main label="Move them to the system’s keychain" onPress={() => void goBack()} />
        </>
      ) : (
        <>
          <Faint>They’re in your system’s own keychain, where they belong.</Faint>
          <LeaveKeychain onDone={() => void lookAgain()} />
        </>
      )}
      {problem ? <Problem>{problem}</Problem> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 12, alignItems: 'flex-start' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
