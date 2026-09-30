import {
  Box,
  Briefcase,
  Camera,
  Gamepad2,
  Headphones,
  Heart,
  MessageCircle,
  Newspaper,
  Palette,
  ShoppingBag,
  Sparkles,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react-native';

/**
 * Preset glyph set for drawer icons - a lightweight stand-in for browsing an
 * icon pack's full drawable set (which iconpack-module doesn't expose yet;
 * it only resolves a specific app's icon, not a pack's whole icon list).
 */
export const DRAWER_ICONS = {
  box: Box,
  briefcase: Briefcase,
  camera: Camera,
  games: Gamepad2,
  entertainment: Headphones,
  favorites: Heart,
  messaging: MessageCircle,
  news: Newspaper,
  creativity: Palette,
  shopping: ShoppingBag,
  sparkles: Sparkles,
  social: Users,
  finance: Wallet,
  tools: Wrench,
} as const;

export type DrawerIconKey = keyof typeof DRAWER_ICONS;

export const DEFAULT_DRAWER_ICON: DrawerIconKey = 'box';

export const DRAWER_ICON_ORDER: DrawerIconKey[] = Object.keys(DRAWER_ICONS) as DrawerIconKey[];
