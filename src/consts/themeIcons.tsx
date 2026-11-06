import { Droplet, Focus, Moon, Palette, Sun, SunMedium } from 'lucide-react-native';

import type { ThemeId } from '@/consts/colors';

export const THEME_ICON: Record<ThemeId, React.ComponentType<{ size: number; color: string }>> = {
  light: SunMedium,
  dark: Moon,
  focus: Focus,
  sun: Sun,
  accent: Droplet,
  you: Palette,
};
