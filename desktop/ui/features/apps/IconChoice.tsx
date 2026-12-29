import { Row } from '@/ui/Row';

import { host } from '../../link/host';
import { usePrefs } from '../../link/prefs';

/** In LeafDesk's settings. */
export function IconChoice() {
  const { appsIcon, appsTaskbar, trayStyle } = usePrefs();
  const setIcon = (on: boolean) => {
    usePrefs.setState({ appsIcon: on });
    void host.call('show_apps_icon', { on });
  };
  const setTaskbar = (on: boolean) => {
    usePrefs.setState({ appsTaskbar: on });
    void host.call('show_apps_taskbar', { on });
  };
  return (
    <>
      {trayStyle === 'classic' ? <Row variant="toggle" label="Show Android app launcher in the system tray" description="Opens your phone’s apps from an icon by the clock" value={appsIcon} onValueChange={setIcon} /> : null}
      {host.windows && trayStyle === 'classic' ? <Row variant="toggle" label="Show Android app launcher in the taskbar" description="Right-click it there to pin it, so it stays when LeafDesk is closed" value={appsTaskbar} onValueChange={setTaskbar} /> : null}
    </>
  );
}
