import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Surface } from '@/ui/Surface';

import { host, type PasswordAsked } from '../link/host';

import { Button } from './Button';
import { Field } from './Field';
import { useKeys } from './mouse';
import { askingBox, Over } from './Moving';
import { Faint, Problem, Title } from './Words';

/**
 * LeafDesk's own password box, for a Linux system with no prompt of its own. What's typed goes to the Rust side to be checked, and is
 * forgotten here at once. Mounted once in each window.
 */
export function PasswordPrompt() {
  const [asked, setAsked] = useState<PasswordAsked | null>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    void host.passwords(setAsked).then((off) => {
      if (gone) off();
      else stop = off;
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, []);
  return asked ? (
    <Box
      asked={asked}
      onAnswer={(password) => {
        setAsked(null);
        void host.call('password_answer', { password });
      }}
    />
  ) : null;
}

function Box({ asked, onAnswer }: { asked: PasswordAsked; onAnswer: (password: string | null) => void }) {
  const [typed, setTyped] = useState('');
  useKeys(({ key }) => {
    if (key !== 'Escape') return false;
    onAnswer(null);
    return true;
  });
  return (
    <Over style={styles.over} scrim={<View style={[StyleSheet.absoluteFill, styles.scrim]} />}>
      <Surface material="sheet" radius={26} style={styles.box} aria-modal {...askingBox}>
        <Title>Is it you?</Title>
        <Faint>{`${asked.why}. Type your computer’s password.`}</Faint>
        {asked.wrong ? <Problem>{asked.wrong}</Problem> : null}
        <Field secret select={[0, 0]} value={typed} onChange={setTyped} onEnter={() => typed && onAnswer(typed)} placeholder="Password" label="Password" />
        <View style={styles.buttons}>
          <Button label="Cancel" onPress={() => onAnswer(null)} />
          <Button main label="Unlock" onPress={() => typed && onAnswer(typed)} />
        </View>
      </Surface>
    </Over>
  );
}

const styles = StyleSheet.create({
  over: { alignItems: 'center', justifyContent: 'center', padding: 20 },
  scrim: { backgroundColor: '#0008' },
  box: { width: '100%', maxWidth: 380, padding: 20, gap: 12 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
});
