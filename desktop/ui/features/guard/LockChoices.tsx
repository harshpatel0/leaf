import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';

import { setLock, useGuard } from '../../link/guard';
import type { Area } from '../../link/host';
import { Faint, Title } from '../../parts/Words';

const AREAS: { area: Area; label: string; about: string }[] = [
  { area: 'app', label: 'Opening LeafDesk', about: 'It connects to your phone only once you’ve unlocked it, and locks when you close its window' },
  { area: 'photos', label: 'Photos', about: 'Your phone’s photos, videos and albums. They’re among its files too, so lock those as well' },
  { area: 'files', label: 'Files', about: 'Looking through your phone’s files, and getting them' },
  { area: 'screen', label: 'Your phone’s screen', about: 'Seeing and using it from here, and unlocking it. If it’s open, it closes with LeafDesk’s window' },
  { area: 'apps', label: 'Apps in their own window', about: 'Asked each time you open one, and nothing of it is shown until then. They can be used from here even while your phone is locked' },
];

/** In LeafDesk's settings: what opens only for you. */
export function LockChoices() {
  const { locks, method, unable } = useGuard();
  return (
    <View style={styles.all}>
      <Title>Locks</Title>
      <Faint>{`Choose what needs ${method === 'Windows Hello' ? 'Windows Hello: your face, fingerprint or PIN' : method} first. Photos and files lock again after 10 minutes without use, and everything does when you close the window. This keeps out people at your computer, not programs running on it.`}</Faint>
      {unable ? <Faint>{`${unable}.`}</Faint> : null}
      {AREAS.map(({ area, label, about }) =>
        // One that's on can always be seen, even where it can't be changed.
        unable && !locks.on.includes(area) ? null : (
          <Row key={area} variant="toggle" label={label} description={about} value={locks.on.includes(area)} onValueChange={(on) => void setLock(area, on)} />
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: 10 } });
