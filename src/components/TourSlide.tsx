import { Bell, Eye, Grid3x3, Hand, Layers, Leaf as LeafGlyph, LayoutGrid, MessageCircle, Palette, Pin, Search, ShieldCheck, SlidersHorizontal, Sparkles, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { TourDemo } from '@/components/TourDemo';
import { CardPreviewSheet } from '@/components/CardPreviewSheet';
import type { WidgetType } from '@/data/rootStore';
import { useColors } from '@/hooks/useColors';
import { useFontFamily, useHeadingStyle } from '@/hooks/useFontFamily';
import { WIDGET_ORDER, WIDGETS } from '@/root/registry';
import { PressableSurface, Surface } from '@/ui/Surface';

export interface Slide {
  id: string;
  Icon: LucideIcon;
  title: string;
  sub: string;
  /** "Gesture - what it does" lines. */
  points?: { how: string; what: string }[];
  /** Shows every widget as a chip grid. */
  widgets?: boolean;
}

export const SLIDES: Slide[] = [
  {
    id: 'pages',
    Icon: Layers,
    title: 'Three pages',
    sub: 'Swipe sideways between them. Home always lands on Tiles, and back from Root or Drawer returns there.',
    points: [
      { how: 'Root', what: 'A feed of widget cards - weather, news, notes, timers and more.' },
      { how: 'Tiles', what: 'Home. Your apps, grouped into drawers.' },
      { how: 'Drawer', what: 'Every app, A to Z.' },
    ],
  },
  {
    id: 'tiles',
    Icon: LayoutGrid,
    title: 'Tiles',
    sub: 'Your home screen: one heavy-lettered row per drawer.',
    points: [
      { how: 'Tap a name', what: 'Opens the drawer inline, apps in a 5-column grid.' },
      { how: 'Swipe down', what: 'Your message notifications slide down as cards: reply, clear (swipe right) or save for later (swipe left). Close / open all drawers is in the Leaf menu.' },
      { how: 'Hold a name', what: 'Rename, change the glyph, reorder, delete or pick its apps.' },
      { how: 'Notifications', what: 'A short accent dash after a name, or a dot on a tile, means an app has one.' },
      { how: 'Tile styles', what: 'Classic, Highlight, Marker or Wide - Wide shows shortcut chips like “New tab”.' },
    ],
  },
  {
    id: 'pinned',
    Icon: Pin,
    title: 'Pinned & folders',
    sub: 'Keep the things you use most within thumb reach.',
    points: [
      { how: 'Pin an app', what: 'It sits just above the bar, always in reach.' },
      { how: 'Pin a card', what: 'A Root widget becomes a slim strip at the top of Tiles.' },
      { how: 'Folders', what: 'Group apps and shortcuts into one tile - tap to open it out beside the folder.' },
      { how: 'Tuck away', what: 'Optionally hide pinned tiles below the screen; swipe up from the bottom to bring them back.' },
    ],
  },
  {
    id: 'drawer',
    Icon: Grid3x3,
    title: 'The Drawer',
    sub: 'Every app, alphabetical, with letter headers.',
    points: [
      { how: 'A–Z rail', what: 'Drag along the right edge to jump to a letter.' },
      { how: 'Hold, then drag', what: 'Pick an app up and drop it into a drawer on Tiles.' },
    ],
  },
  {
    id: 'hold',
    Icon: Hand,
    title: 'Hold anything',
    sub: 'Holding an app - on Tiles, in the Drawer or in search - opens its sheet.',
    points: [
      { how: 'Look', what: 'Tile style, and which drawer or folder it lives in.' },
      { how: 'Name & icon', what: 'Give an app your own name, or a picture from your gallery as its icon.' },
      { how: 'Actions', what: 'Pin, hide, app info and uninstall.' },
      { how: 'Shortcuts', what: 'Every shortcut the app offers - any of them can become its own tile.' },
      { how: 'Hold, then move', what: 'Keep your finger down and drag to rearrange or move it between drawers.' },
    ],
  },
  {
    id: 'search',
    Icon: Search,
    title: 'Search',
    sub: 'Tap the bar. The best match sits right above the keyboard.',
    points: [
      { how: 'Tiles & Drawer', what: 'Search apps and their shortcuts - “chrome incog”. Hold a result for its sheet.' },
      { how: 'On Root', what: 'Search your widgets, or type a command: “timer 5m”, “weather perth”, “2*2”.' },
    ],
  },
  {
    id: 'glance',
    Icon: Eye,
    title: 'At a Glance',
    sub: 'One slim card above the search bar for whatever matters right now. Swipe it up and the next one rises, as many times as you like.',
    points: [
      { how: 'What shows', what: 'New chats, missed calls, verification codes, parcels, your next train, calendar events, to-dos, countdowns and weather warnings.' },
      { how: 'Chats', what: 'Tap one to reply right there.' },
      { how: 'Codes', what: 'Tap a verification code to copy it. It disappears after ten minutes.' },
      { how: 'Yours to choose', what: 'Switch any source off, or add other apps, in Settings → At a Glance.' },
    ],
  },
  {
    id: 'messages',
    Icon: MessageCircle,
    title: 'Pull down for everything',
    sub: 'Swipe down on Tiles and your message notifications slide down as cards.',
    points: [
      { how: 'Reply', what: 'Tap a card and answer without opening the app.' },
      { how: 'Swipe right', what: 'Clear it.' },
      { how: 'Swipe left', what: 'Save it for later: it waits in your Reminders card.' },
    ],
  },
  {
    id: 'leaf',
    Icon: LeafGlyph,
    title: 'The Leaf button',
    sub: 'The circle at the end of the bar.',
    points: [
      { how: 'Hold', what: 'A menu grows upward. Drag to an item and let go to run it.' },
      { how: 'Everywhere', what: 'Theme switches and Settings.' },
      { how: 'Per page', what: 'Root adds “Add widget” and “Cards” (switch cards on and off); Tiles adds “New drawer”.' },
    ],
  },
  {
    id: 'assistant',
    Icon: Sparkles,
    title: 'Leaf Assistant',
    sub: 'Ask your cards a question, or have it do something. It isn’t a chatbot: it answers from your own cards and jumps to them.',
    points: [
      { how: 'Pull down', what: 'From the top of a page, pull down to open it.' },
      { how: 'Or the sparkle', what: 'In the search bar on Root.' },
      { how: 'Ask', what: '“When’s my next train?”, “what’s on my shopping list?”, “what’s the weather in Perth?”' },
      { how: 'Do', what: '“Set a timer for 5 minutes”, “remind me to call mum at 5pm”, “switch to the light theme”.' },
    ],
  },
  {
    id: 'widgets',
    Icon: LayoutGrid,
    title: 'Root widgets',
    sub: 'Add as many cards as you like, in any order. Each one has its own settings.',
    widgets: true,
  },
  {
    id: 'cards',
    Icon: SlidersHorizontal,
    title: 'Working with cards',
    sub: 'Every card behaves the same way.',
    points: [
      { how: '→ / ↓', what: 'Tap a card’s title arrow to collapse or expand it.' },
      { how: 'Swipe left', what: 'From a card’s right edge: pin, full screen, settings, delete.' },
      { how: 'Settings', what: 'Open inside the card - its position, plus the widget’s own options.' },
      { how: 'Android widgets', what: 'Host any real Android widget in the same frame.' },
    ],
  },
  {
    id: 'live',
    Icon: Bell,
    title: 'Live notifications',
    sub: 'When an app posts something ongoing - music, a delivery, a timer - a Live card appears on Root by itself.',
    points: [
      { how: 'Shaped by content', what: 'A player, a progress bar or segmented progress - chosen from what the app posts.' },
      { how: 'Pin it', what: 'Keep the Live card on Tiles, and hide any app you don’t want in it.' },
    ],
  },
  {
    id: 'look',
    Icon: Palette,
    title: 'Make it yours',
    sub: 'Settings → the look.',
    points: [
      { how: 'Theme', what: 'Dark and Light tint your background; Focus is pure black; Sun is pure white.' },
      { how: 'Surfaces', what: 'Classic (flat) or Glass (frosted).' },
      { how: 'Accent & font', what: 'Any accent colour - lime by default - and a choice of typefaces.' },
      { how: 'Background & icons', what: 'Your wallpaper, Unsplash pictures, and icon packs.' },
    ],
  },
  {
    id: 'yours',
    Icon: ShieldCheck,
    title: 'Yours to keep',
    sub: 'A few things that keep Leaf tidy.',
    points: [
      { how: 'Hidden apps', what: 'Hide apps from Tiles and the Drawer, and choose whether search still finds them.' },
      { how: 'Haptics', what: 'Tune the feedback.' },
      { how: 'Backup', what: 'Save your setup to a file and restore it later.' },
      { how: 'Settings search', what: 'Type in the bar on the Settings screen to find any option.' },
    ],
  },
];

/** One slide's content (icon, title, what-it-does lines, or the widget chips): shared by the tour and first-run setup. */
export function TourSlide({ slide }: { slide: Slide }) {
  const colors = useColors();
  const fonts = useFontFamily();
  const heading = useHeadingStyle();
  const [preview, setPreview] = useState<WidgetType | null>(null);
  return (
    <View style={styles.slide}>
      <TourDemo id={slide.id} />
      <Surface material="inset" radius={22} style={styles.iconBox}>
        <slide.Icon size={28} color={colors.accent} />
      </Surface>
      <Text style={[styles.title, { color: colors.text, fontFamily: fonts.heavy }, heading]}>{slide.title}</Text>
      <Text style={[styles.sub, { color: colors.textMuted, fontFamily: fonts.regular }]}>{slide.sub}</Text>

      {slide.points ? (
        <View style={styles.points}>
          {slide.points.map((p) => (
            <View key={p.how} style={styles.point}>
              <Text style={[styles.how, { color: colors.text, fontFamily: fonts.bold }]}>{p.how}</Text>
              <Text style={[styles.what, { color: colors.textMuted, fontFamily: fonts.regular }]}>{p.what}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {slide.widgets ? (
        <View style={styles.chips}>
          {WIDGET_ORDER.map((type) => {
            const def = WIDGETS[type];
            return (
              <PressableSurface key={type} material="inset" radius={18} style={styles.chip} onPress={() => setPreview(type)}>
                <def.Icon size={16} color={colors.text} />
                <Text style={[styles.chipLabel, { color: colors.text, fontFamily: fonts.medium }]}>{def.name}</Text>
              </PressableSurface>
            );
          })}
        </View>
      ) : null}
      {slide.widgets ? <CardPreviewSheet type={preview} onClose={() => setPreview(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slide: { gap: 10 },
  iconBox: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { fontSize: 34, letterSpacing: -0.5 },
  sub: { fontSize: 16, lineHeight: 22 },
  points: { marginTop: 16, gap: 16 },
  point: { gap: 2 },
  how: { fontSize: 16 },
  what: { fontSize: 15, lineHeight: 21 },
  chips: { marginTop: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 40 },
  chipLabel: { fontSize: 14 },
});
