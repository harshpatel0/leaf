import { AppWindow, MonitorSmartphone } from 'lucide-react-native';

import { openScreen } from '.';

/** The two ways to see your phone here. */
export const WAYS = [
  { label: 'Phone view', about: 'What’s on your phone, to use from here', Icon: MonitorSmartphone, onPress: () => void openScreen('screen') },
  { label: 'Desktop view', about: 'A desktop beside what’s on your phone', Icon: AppWindow, onPress: () => void openScreen('desktop') },
];
