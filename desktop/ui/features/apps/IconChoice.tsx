import { Row } from '@/ui/Row';

import { host } from '../../link/host';
import { usePrefs } from '../../link/prefs';

/** In LeafDesk's settings. */
export function IconChoice() {
  const on = usePrefs(({ appsIcon }) => appsIcon);
  const set = (next: boolean) => {
    usePrefs.setState({ appsIcon: next });
    void host.call('show_apps_icon', { on: next });
  };
  return <Row variant="toggle" label="Phone apps by the clock" description="An icon of its own next to LeafDesk’s. Press it to pick an app from your phone, and it opens in its own window" value={on} onValueChange={set} />;
}
