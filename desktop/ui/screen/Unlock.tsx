import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';
import { Sheet } from '@/ui/Sheet';

import { host, type ScreenAbout } from '../link/host';
import { Button } from '../parts/Button';
import { Field } from '../parts/Field';
import { Faint, Problem } from '../parts/Words';

export interface Asking {
  /** How many wrong ones in a row. */
  wrong: number;
  /** The wrong one was the one it remembered. */
  old?: boolean;
  /** For another one to remember. It's tried first. */
  changing?: boolean;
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
    <Sheet visible={asking !== null} onClose={onClose} title={asking?.changing ? 'Change the remembered PIN' : 'Unlock your phone'}>
      {asking ? <Ask asking={asking} {...rest} /> : null}
    </Sheet>
  );
}

const SHORTEST = 4;
/** Android makes you wait after this many, on most phones. */
const MOST = 5;

function wrongText(times: number): string {
  if (times === 1) return 'That PIN isn’t right. Try again.';
  const start = `That PIN isn’t right either. That’s ${times} wrong tries`;
  return times < MOST ? `${start}, and most phones make you wait after ${MOST}.` : `${start}, so your phone may be making you wait. Look at it before you try again.`;
}

function Ask({ asking, about, onPin, onForget }: Omit<Props, 'asking' | 'onClose'> & { asking: Asking }) {
  const [pin, setPin] = useState('');
  const [remember, setRemember] = useState(false);
  const { wrong, old, changing } = asking;
  // Android has none shorter, so it isn't worth a try.
  const short = pin.length < SHORTEST;
  const go = () => {
    if (!short) onPin(pin, remember);
  };
  return (
    <View style={styles.all}>
      {old ? <Problem>The PIN it remembered no longer works, so it’s been forgotten. Type the one your phone has now.</Problem> : wrong > 0 ? <Problem>{wrongText(wrong)}</Problem> : null}
      {changing ? (
        <Faint>For when you’ve changed the PIN on your phone. Your phone locks for a moment to check this one, and the old one is kept unless it’s right.</Faint>
      ) : wrong === 0 && !old ? (
        <Faint>A pattern has to be drawn on the picture of your phone instead.</Faint>
      ) : null}
      <Field secret value={pin} onChange={setPin} onEnter={go} placeholder="PIN or password" label="PIN or password" select={[0, 0]} />
      {pin && short ? <Faint>{`It has at least ${SHORTEST} numbers or letters.`}</Faint> : null}
      {changing ? null : about.unable ? (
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
        <Button main label={changing ? 'Check and save' : 'Unlock'} onPress={go} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { paddingHorizontal: 22, gap: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 10 },
});
