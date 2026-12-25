import { AppWindow, MonitorSmartphone } from 'lucide-react-native';
import { useWindowDimensions } from 'react-native';

import { IconButton } from '../../parts/IconButton';
import { openMenu } from '../../parts/Menu';
import { TIGHT } from '../../parts/widths';

import { openScreen, useFinding } from '.';

const WAYS = [
  { label: 'Your phone’s screen', Icon: MonitorSmartphone, onPress: () => void openScreen('screen') },
  { label: 'Desktop view', Icon: AppWindow, onPress: () => void openScreen('desktop') },
];

/** In the title bar: a button for each, or one with a menu when there's little room. */
export function ScreenButton() {
  const { busy } = useFinding();
  const { width } = useWindowDimensions();
  if (width < TIGHT) return <IconButton bare hinted Icon={MonitorSmartphone} label="Your phone’s screen or desktop view" disabled={busy} onPress={(event) => openMenu(event, WAYS)} />;
  return WAYS.map((way) => <IconButton key={way.label} bare hinted {...way} disabled={busy} />);
}
