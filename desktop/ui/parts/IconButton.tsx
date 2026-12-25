import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { pressed, type Mouse } from './mouse';

interface Props {
  Icon: LucideIcon;
  label: string;
  onPress: (event: Mouse) => void;
  disabled?: boolean;
  /** On, for one that switches something. */
  on?: boolean;
  /** Straight on the page, not on a card. */
  bare?: boolean;
  size?: number;
}

export function IconButton({ Icon, label, onPress, disabled = false, on = false, bare = false, size = 18 }: Props) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={pressed(onPress)}
      style={(state) => [styles.button, { opacity: disabled ? 0.35 : 1 }, (on || (state as { hovered?: boolean }).hovered) && { backgroundColor: bare ? '#8883' : colors.surfaceElevated }]}
    >
      <Icon size={size} color={on ? colors.accentText : bare ? colors.onPage : colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({ button: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' } });
