import { AppWindow, Power } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColors';

import type { WindowFeature } from '../link/feature';
import { isShut, useGuard } from '../link/guard';
import { host } from '../link/host';
import { begin, connected, useLink } from '../link/link';
import { Column } from '../Panels';
import { Button } from '../parts/Button';
import { IconButton } from '../parts/IconButton';
import { Locked } from '../parts/Locked';
import { useKeys } from '../parts/mouse';
import { Plate } from '../parts/Plate';
import { TitleText } from '../parts/TitleText';
import { Faint, Title } from '../parts/Words';

const openMain = () => void host.call('open_main');

interface Props {
  /** Whose words go under the phone's name. */
  status?: WindowFeature[];
  /** What it's for, once LeafDesk is running and there's a phone. `here`: it's connected. */
  children: (here: boolean) => ReactNode;
}

/** What the windows that come up from the tray have in common: the phone's name along the top, and what's in the way if something is. */
export function Small({ status = [], children }: Props) {
  const colors = useColors();
  const { phone, here, running, problem } = useSmall();
  return (
    <>
      <Plate radius={20} style={styles.top}>
        <View style={styles.row}>
          {phone && running ? <View style={[styles.dot, { backgroundColor: here ? colors.accent : colors.danger }]} /> : null}
          <View style={styles.fill}>
            <TitleText strong>{phone && running ? phone.name : 'LeafDesk'}</TitleText>
          </View>
          <IconButton bare hinted Icon={AppWindow} label="Open LeafDesk" onPress={openMain} />
          <IconButton bare hinted Icon={Power} label="Exit LeafDesk" onPress={() => void host.call('quit')} />
        </View>
        {running && here && status.length > 0 ? <View style={styles.row}>{status.map(({ name, Status }) => (Status ? <Status key={name} /> : null))}</View> : null}
      </Plate>
      {problem ? <Column style={styles.column}>{problem}</Column> : children(here)}
    </>
  );
}

/** For both kinds of tray window: Escape puts it away, and `problem` is whatever's in the way of showing anything of the phone's. */
export function useSmall() {
  const link = useLink();
  const guard = useGuard();
  useKeys(({ key }) => {
    if (key !== 'Escape') return false;
    void host.call('hide_tray');
    return true;
  });
  const { begun } = link;
  const phone = link.phones.find((p) => p.id === link.phone);
  const here = connected(link);
  const shut = begun?.state === 'locked' || isShut('app', guard);
  const running = begun?.state === 'ready' && !shut;

  const inTheWay = () => {
    if (shut) return <Plate style={styles.box}><Locked area="app" title="LeafDesk" onOpen={() => void begin()} /></Plate>;
    if (!begun) return <Plate style={styles.box}><Faint>Starting…</Faint></Plate>;
    // Whatever's in the way is dealt with there.
    if (!running) return <Elsewhere title="LeafDesk needs a look">Open it to see what’s in the way.</Elsewhere>;
    if (!phone) return <Elsewhere title="No phone yet">Open LeafDesk to pair yours.</Elsewhere>;
    return null;
  };
  return { phone, here, running, problem: inTheWay() };
}

export function Elsewhere({ title, children }: { title: string; children: string }) {
  return (
    <Plate style={styles.box}>
      <Title>{title}</Title>
      <Faint>{children}</Faint>
      <View style={styles.row}>
        <Button label="Open LeafDesk" onPress={openMain} />
      </View>
    </Plate>
  );
}

const styles = StyleSheet.create({
  top: { marginHorizontal: 12, marginTop: 10, marginBottom: 6, paddingLeft: 14, paddingRight: 6, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fill: { flex: 1, minWidth: 0 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  column: { flex: 1, minHeight: 0 },
  box: { padding: 20, gap: 12 },
});
