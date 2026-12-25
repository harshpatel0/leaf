import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';
import { Sheet } from '@/ui/Sheet';

import { host, type ScreenAbout } from '../link/host';
import { Button } from '../parts/Button';
import { Field } from '../parts/Field';
import { Faint, Problem } from '../parts/Words';

export interface Asking {
  /** After a wrong one. */
  wrong: boolean;
}

interface Props {
  asking: Asking | null;
  about: ScreenAbout;
  onClose: () => void;
  onPin: (pin: string, remember: boolean) => void;
  onForget: () => void;
}

/** Your phone's PIN, typed here instead of on it. */
export function Unlock({ asking, onClose, ...rest }: Props) {
  return (
    <Sheet visible={asking !== null} onClose={onClose} title="Unlock your phone">
      {asking ? <Ask asking={asking} {...rest} /> : null}
    </Sheet>
  );
}

function Ask({ asking, about, onPin, onForget }: Omit<Props, 'asking' | 'onClose'> & { asking: Asking }) {
  const [pin, setPin] = useState('');
  const [remember, setRemember] = useState(false);
  const go = () => {
    if (pin) onPin(pin, remember);
  };
  return (
    <View style={styles.all}>
      {asking.wrong ? <Problem>That wasn’t it. After a few wrong tries, your phone makes you wait.</Problem> : <Faint>A pattern has to be drawn on the picture of your phone instead.</Faint>}
      <Field secret value={pin} onChange={setPin} onEnter={go} placeholder="PIN or password" label="PIN or password" select={[0, 0]} />
      {about.unable ? (
        <Faint>{`${about.unable}.`}</Faint>
      ) : (
        <Row
          variant="toggle"
          label="Remember it on this computer"
          description={`It’s kept in your system’s keychain, and anyone who can open LeafDesk here could open your phone. ${host.windows ? 'Lock the phone’s screen with Windows Hello too, in LeafDesk’s settings.' : ''}`.trim()}
          value={remember}
          onValueChange={setRemember}
        />
      )}
      <View style={styles.row}>
        {about.remembered ? <Button label="Forget the PIN" onPress={onForget} /> : null}
        <Button main label="Unlock" onPress={go} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: 22, gap: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10 },
});
