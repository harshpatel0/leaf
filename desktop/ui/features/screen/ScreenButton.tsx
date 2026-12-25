import { AppWindow, MonitorSmartphone } from 'lucide-react-native';

import { IconButton } from '../../parts/IconButton';

import { openScreen, useFinding } from '.';

/** In the title bar. */
export function ScreenButton() {
  const { busy } = useFinding();
  return (
    <>
      <IconButton bare hinted Icon={MonitorSmartphone} label="Your phone’s screen" disabled={busy} onPress={() => void openScreen('screen')} />
      <IconButton bare hinted Icon={AppWindow} label="Desktop view" disabled={busy} onPress={() => void openScreen('desktop')} />
    </>
  );
}
