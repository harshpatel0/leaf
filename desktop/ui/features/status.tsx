import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  BatteryWarning,
  BellOff,
  Globe,
  HardDrive,
  Leaf,
  Moon,
  Signal,
  Vibrate,
  Wifi,
  WifiOff,
  type LucideIcon,
} from 'lucide-react-native';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { create } from 'zustand';

import type { DeskPhoneStatus } from '@/desk/format';
import { useColors } from '@/hooks/useColors';

import type { WindowFeature } from '../link/feature';
import { hint } from '../parts/mouse';
import { useOnPage } from '../parts/onPage';
import { TitleText } from '../parts/TitleText';
import { Faint } from '../parts/Words';

const useStatus = create<{ status: DeskPhoneStatus | null }>()(() => ({ status: null }));

/** One thing about the phone. `label` says all of it, when pointed at and to a screen reader; `text` is what's beside the icon. */
interface Stat {
  Icon: LucideIcon;
  label: string;
  text?: string;
  /** Instead of that, where there's less room. */
  short?: string;
  look?: 'good' | 'bad';
}

const NETWORK: Record<DeskPhoneStatus['network'], Stat> = {
  wifi: { Icon: Wifi, label: 'On WiFi' },
  mobile: { Icon: Signal, label: 'On mobile data' },
  other: { Icon: Globe, label: 'Online' },
  none: { Icon: WifiOff, label: 'No internet', look: 'bad' },
};

const LOW = 15;
/** From this wide, the title bar has room for how long it'll charge. */
const LONG = 1360;

const timeOf = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`);

function battery(level: number, { charging, charger, minutesToFull }: DeskPhoneStatus): Stat {
  if (!charging) {
    const Icon = level <= LOW ? BatteryWarning : level < 40 ? BatteryLow : level < 80 ? BatteryMedium : BatteryFull;
    return { Icon, text: `${level}%`, label: `Battery ${level}%`, look: level <= LOW ? 'bad' : undefined };
  }
  const how = charger === 'wireless' ? 'charging wirelessly' : 'charging';
  const left = minutesToFull ? timeOf(minutesToFull) : null;
  return {
    Icon: BatteryCharging,
    text: level >= 100 ? 'Full' : left ? `${level}%, full in ${left}` : `${level}%`,
    short: level >= 100 ? 'Full' : `${level}%`,
    label: level >= 100 ? 'Battery full, still plugged in' : `Battery ${level}%, ${how}${left ? `, full in about ${left}` : ''}`,
    look: 'good',
  };
}

function statsOf(status: DeskPhoneStatus): Stat[] {
  const stats: Stat[] = [];
  if (status.battery !== null) stats.push(battery(status.battery, status));
  if (status.batterySaver) stats.push({ Icon: Leaf, label: 'Battery Saver is on' });
  stats.push(NETWORK[status.network]);
  if (status.doNotDisturb) stats.push({ Icon: Moon, label: 'Do Not Disturb is on' });
  else if (status.ringer === 'vibrate') stats.push({ Icon: Vibrate, label: 'On vibrate' });
  else if (status.ringer === 'silent') stats.push({ Icon: BellOff, label: 'On silent' });
  return stats;
}

function Status() {
  const { status } = useStatus();
  const colors = useColors();
  const page = useOnPage();
  const { width } = useWindowDimensions();
  if (!status) return null;
  return (
    <View style={styles.row}>
      {statsOf(status).map(({ Icon, label, text, short, look }) => (
        <View key={label} {...hint(label)} accessible accessibilityLabel={label} style={styles.stat}>
          <Icon size={16} color={look === 'bad' ? colors.danger : look === 'good' ? colors.accentText : page.strong} />
          {text ? <TitleText strong>{width < LONG && short ? short : text}</TitleText> : null}
        </View>
      ))}
    </View>
  );
}

/** Room left on the phone, for the pages it matters on. */
export function FreeSpace() {
  const { status } = useStatus();
  const colors = useColors();
  if (!status) return null;
  const free = Math.round(status.freeGb);
  const label = `${free} GB of storage free on your phone`;
  return (
    <View {...hint(label)} accessible accessibilityLabel={label} style={styles.free}>
      <HardDrive size={15} color={free < 2 ? colors.danger : colors.textMuted} />
      <Faint>{`${free} GB free`}</Faint>
    </View>
  );
}

/** Battery, network and so on. */
export const status: WindowFeature = {
  name: 'status',
  hear: { phone: (message) => useStatus.setState({ status: message.status }) },
  gone: () => useStatus.setState({ status: null }),
  Status,
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1, minWidth: 0 },
  free: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34, flexShrink: 1, minWidth: 0 },
});
