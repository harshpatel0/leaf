import { AppWindow, Power } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { Shell } from '../App';
import { IN_TRAY } from '../features';
import { isShut, useGuard } from '../link/guard';
import { host } from '../link/host';
import { begin, connected, useLink } from '../link/link';
import { Column, usePanels } from '../Panels';
import { Button } from '../parts/Button';
import { IconButton } from '../parts/IconButton';
import { Locked } from '../parts/Locked';
import { useKeys } from '../parts/mouse';
import { Plate } from '../parts/Plate';
import { TitleText } from '../parts/TitleText';
import { Faint, Title } from '../parts/Words';

const openMain = () => void host.call('open_main');

/** The window a click on LeafDesk's icon in the tray brings up: what's worth a look, without opening all of it (src-tauri/src/tray.rs). */
export function TrayApp() {
  return (
    <Shell features={IN_TRAY}>
      <Tray />
    </Shell>
  );
}

function Tray() {
  const colors = useColors();
  const link = useLink();
  const guard = useGuard();
  const panels = usePanels(IN_TRAY);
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

  const body = () => {
    if (shut) return <Plate style={styles.box}><Locked area="app" title="LeafDesk" onOpen={() => void begin()} /></Plate>;
    if (!begun) return <Plate style={styles.box}><Faint>Starting…</Faint></Plate>;
    // Whatever's in the way is dealt with there.
    if (!running) return <Elsewhere title="LeafDesk needs a look">Open it to see what’s in the way.</Elsewhere>;
    if (!phone) return <Elsewhere title="No phone yet">Open LeafDesk to pair yours.</Elsewhere>;
    return (
      <>
        {here ? null : <Elsewhere title="Not connected">Your cards are as they were. The rest comes back with your phone.</Elsewhere>}
        {panels('top', 'left', 'middle')}
      </>
    );
  };
  return (
    <>
      <View style={styles.top}>
        <View style={styles.row}>
          {phone && running ? <View style={[styles.dot, { backgroundColor: here ? colors.accent : colors.danger }]} /> : null}
          <View style={styles.fill}>
            <TitleText strong>{phone && running ? phone.name : 'LeafDesk'}</TitleText>
          </View>
          <IconButton bare hinted Icon={AppWindow} label="Open LeafDesk" onPress={openMain} />
          <IconButton bare hinted Icon={Power} label="Exit LeafDesk" onPress={() => void host.call('quit')} />
        </View>
        {running && here ? <View style={styles.row}>{IN_TRAY.map(({ name, Status }) => (Status ? <Status key={name} /> : null))}</View> : null}
      </View>
      <Column style={styles.column}>{body()}</Column>
    </>
  );
}

function Elsewhere({ title, children }: { title: string; children: string }) {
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
  top: { paddingLeft: 20, paddingRight: 12, paddingTop: 8, paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fill: { flex: 1, minWidth: 0 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  column: { flex: 1, minHeight: 0 },
  box: { padding: 20, gap: 12 },
});
