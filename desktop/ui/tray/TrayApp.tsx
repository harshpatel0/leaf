import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { Shell } from '../App';
import { IN_TRAY } from '../features';
import { Column, usePanels } from '../Panels';
import { usePrefs } from '../link/prefs';

import { LeafTray } from './launcher/LeafTray';
import { Elsewhere, Small } from './Small';

/** The window a click on LeafDesk's icon in the tray brings up: what's worth a look, without opening all of it (src-tauri/src/tray.rs). */
export function TrayApp() {
  const style = usePrefs((prefs) => prefs.trayStyle);
  // What a window hears from is settled as it opens, so changing over starts it again.
  const [opened] = useState(style);
  useEffect(() => {
    if (style !== opened) location.reload();
  }, [style, opened]);
  if (opened === 'leaf') return <LeafTray />;
  return (
    <Shell features={IN_TRAY}>
      <Tray />
    </Shell>
  );
}

function Tray() {
  const panels = usePanels(IN_TRAY);
  return (
    <Small status={IN_TRAY}>
      {(here) => (
        <Column style={styles.column}>
          {here ? null : <Elsewhere title="Not connected">Your cards are as they were. The rest comes back with your phone.</Elsewhere>}
          {panels('top', 'left', 'middle')}
        </Column>
      )}
    </Small>
  );
}

const styles = StyleSheet.create({ column: { flex: 1, minHeight: 0 } });
