import { MonitorSmartphone } from 'lucide-react-native';
import { useWindowDimensions } from 'react-native';

import { IconButton } from '../../parts/IconButton';
import { openMenu } from '../../parts/Menu';
import { TIGHT } from '../../parts/widths';

import { useFinding } from '.';
import { WAYS } from './ways';

/** In the title bar: a button for each, or one with a menu when there's little room. */
export function ScreenButton() {
  const { busy } = useFinding();
  const { width } = useWindowDimensions();
  if (width < TIGHT) return <IconButton bare hinted Icon={MonitorSmartphone} label="Phone or desktop view" disabled={busy} onPress={(event) => openMenu(event, WAYS)} />;
  return WAYS.map(({ label, Icon, onPress }) => <IconButton key={label} bare hinted label={label} Icon={Icon} onPress={onPress} disabled={busy} />);
}
