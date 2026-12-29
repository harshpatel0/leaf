import { StyleSheet, View } from 'react-native';

import { Row } from '@/ui/Row';

import { host } from '../../link/host';
import { usePrefs } from '../../link/prefs';
import { Choices } from '../../parts/Choices';
import { Title } from '../../parts/Words';

export function chooseTray(leaf: boolean): void {
  const { appsIcon, appsTaskbar } = usePrefs.getState();
  usePrefs.setState({ trayStyle: leaf ? 'leaf' : 'classic', trayTold: true });
  void host.call('tray_style', { leaf }).catch(() => {});
  void host.call('show_apps_icon', { on: !leaf && appsIcon }).catch(() => {});
  if (host.windows) void host.call('show_apps_taskbar', { on: !leaf && appsTaskbar }).catch(() => {});
}

export function TrayChoice() {
  const { trayStyle, trayPull } = usePrefs();
  const leaf = trayStyle === 'leaf';
  return (
    <View style={styles.all}>
      <Title>Tray window</Title>
      <Row variant="toggle" label="Leaf Runtime in the tray" description="Your phone’s launcher, made for touchpads and touch screens. Off: the classic list, which suits a mouse" value={leaf} onValueChange={chooseTray} />
      {leaf ? (
          <Choices
            title="Pulling down from the top"
            chosen={trayPull}
            choices={[
              { id: 'assistant', label: 'At a Glance, then Leaf Assistant', about: 'Pull for At a Glance, or further for the assistant' },
              { id: 'glance', label: 'At a Glance', about: 'However far you pull' },
              { id: 'off', label: 'Nothing', about: 'No handle at the top' },
            ]}
            onChoose={(pull) => usePrefs.setState({ trayPull: pull })}
          />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: 10 } });
