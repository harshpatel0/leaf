/**
 * Leaf itself in the tray's window: its three pages, bar and At a Glance, from src/, filled with what your phone sends (mirror.ts).
 * What's a computer's own is around them: the header, the page switcher and the touchpad's swipes.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { BottomBar } from '@/components/BottomBar';
import { MessagesPane } from '@/components/MessagesPane';
import { Pager } from '@/components/Pager';
import { DrawerPage } from '@/components/pages/DrawerPage';
import { RootPage } from '@/components/pages/RootPage';
import { TilesPage } from '@/components/pages/TilesPage';
import { StickyPinnedStrip } from '@/components/pinned/StickyPinnedStrip';
import { fixed } from '@/consts/fixed';
import { PageId } from '@/consts/pages';
import { useMessagesStore } from '@/data/messagesStore';
import { CardsSheet } from '@/root/CardsSheet';
import { RestoreArchiveSheet } from '@/root/RestoreArchiveSheet';
import { Sheet } from '@/ui/Sheet';

import { Shell } from '../../App';
import { useAssistant } from '../../features/assistant';
import { AskLeaf } from '../../features/assistant/AskLeaf';
import { Notifications } from '../../features/notifications/Notifications';
import { useSmall } from '../Small';
import { host } from '../../link/host';

import { IN_LEAF } from './features';
import { Header, HEADER } from './Header';
import { Notice } from './Notice';
import { Switcher, SWITCHER_ROOM } from './Switcher';
import { pullsFrom, useSwipes } from './swipes';

const INSETS = { top: HEADER, bottom: 0, left: 0, right: 0 };
// Arranging and themes are the phone's. Every window loads this file, and only the tray's shows Leaf's pages.
if (host.window === 'tray') fixed.on = true;

export function LeafTray() {
  return (
    <Shell features={IN_LEAF}>
      <Leaf />
    </Shell>
  );
}

function Leaf() {
  const { phone, here, problem } = useSmall();
  if (problem) return <View style={styles.problem}>{problem}</View>;
  return (
    <SafeAreaInsetsContext.Provider value={INSETS}>
      <Pages name={phone!.name} here={here} />
    </SafeAreaInsetsContext.Provider>
  );
}

function Pages({ name, here }: { name: string; here: boolean }) {
  const [notifications, setNotifications] = useState(false);
  const glancing = useMessagesStore((state) => state.open);
  const asking = useAssistant((state) => state.open);
  useSwipes();
  // Escape closes At a Glance. Heard before the window takes it for putting itself away (useSmall), which leaves alone what's been dealt with.
  useEffect(() => {
    if (!glancing) return;
    const press = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      useMessagesStore.getState().setOpen(false);
    };
    window.addEventListener('keydown', press, true);
    return () => window.removeEventListener('keydown', press, true);
  }, [glancing]);
  return (
    <View style={styles.all}>
      <Pager pages={{ [PageId.Root]: <RootPage />, [PageId.Tiles]: <TilesPage />, [PageId.Drawer]: <DrawerPage /> }} />
      {/* Out of At a Glance's way: without the phone's blur they'd show through it. */}
      <View style={[StyleSheet.absoluteFill, glancing && styles.unseen]} pointerEvents="box-none">
        <StickyPinnedStrip />
      </View>
      <View style={styles.bar} {...pullsFrom('up')}>
        <BottomBar room={SWITCHER_ROOM} />
        <Switcher />
      </View>
      <CardsSheet />
      <RestoreArchiveSheet />
      <MessagesPane />
      <Header name={name} here={here} onNotifications={() => setNotifications(true)} />
      {asking ? <AskLeaf /> : null}
      <Sheet visible={notifications} onClose={() => setNotifications(false)} title="Notifications">
        <View style={styles.sheet}>
          <Notifications />
        </View>
      </Sheet>
      <Notice />
    </View>
  );
}

const styles = StyleSheet.create({
  all: { flex: 1, minHeight: 0, overflow: 'hidden' },
  problem: { padding: 12 },
  unseen: { opacity: 0 },
  // No box of its own, so what's in it is placed and layered as before.
  bar: { display: 'contents' },
  sheet: { paddingHorizontal: 14 },
});
