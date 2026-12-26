import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet } from 'react-native';

import { useColors } from '@/hooks/useColors';

import { useInset } from './Plate';
import { hint, pressed, type Mouse } from './mouse';
import { useOnPage } from './onPage';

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
  /** Says what it is when pointed at, where its picture might not. */
  hinted?: boolean;
}

export function IconButton({ Icon, label, onPress, disabled = false, on = false, bare = false, size = 18, hinted = false }: Props) {
  const colors = useColors();
  const inset = useInset();
  const page = useOnPage();
  return (
    <Pressable
      {...presses}
      {...(hinted ? hint(label) : null)}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={pressed(onPress)}
      style={(state) => [styles.button, { opacity: disabled ? 0.35 : 1 }, (on || (state as { hovered?: boolean }).hovered) && { backgroundColor: bare ? '#8883' : inset }]}
    >
      <Icon size={size} color={on ? colors.accentText : bare ? page.strong : colors.text} />
    </Pressable>
  );
}

/** It gives a little (motion.ts). */
const presses = { dataSet: { press: '' } } as object;

const styles = StyleSheet.create({ button: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' } });
