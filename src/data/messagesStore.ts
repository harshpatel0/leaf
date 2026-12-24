import { File, Paths } from 'expo-file-system';
import { makeMutable } from 'react-native-reanimated';
import { create } from 'zustand';

import { useRootStore } from '@/data/rootStore';
import {
  dismissNotification,
  getMessageNotifications,
  hasNotificationAccess,
  onNotificationsChanged,
  type NativeMessageNotification,
} from '@/native/notifications';

/**
 * How far the message veil is down (0 closed, 1 open), and the finger pulling it back up (px, 0 or less). Shared so the Tiles page
 * can push its drawers down into the search bar on the very same animation.
 */
export const messagesVeil = {
  progress: makeMutable(0),
  drag: makeMutable(0),
  /** How far Tiles is lifted (px) so the At a Glance card you're replying on clears the keyboard. */
  lift: makeMutable(0),
};

/** A message put aside to answer later. Kept in the Reminders card's data. */
export interface QueuedMessage {
  /** The notification's key (used to open it; falls back to the app). */
  key: string;
  packageName: string;
  title: string;
  text: string;
  iconUri: string | null;
  at: number;
}

interface MessagesState {
  open: boolean;
  /** The veil is being pulled down by a finger on Tiles (it follows the finger before it is open). */
  pulling: boolean;
  setPulling: (pulling: boolean) => void;
  /** Oldest first, so the newest sits at the bottom, under the thumb. Read live from the notification shade; never saved. */
  chats: NativeMessageNotification[];
  access: boolean;
  setOpen: (open: boolean) => void;
  refresh: () => Promise<void>;
}

export const useMessagesStore = create<MessagesState>()((set) => ({
  open: false,
  pulling: false,
  setPulling: (pulling) => {
    set({ pulling });
    // Fill the cards as the veil starts coming down, so they ride on it.
    if (pulling) void useMessagesStore.getState().refresh();
  },
  chats: [],
  access: true,
  setOpen: (open) => set({ open }),
  refresh: async () => {
    const access = await hasNotificationAccess();
    set({ access, chats: access ? await getMessageNotifications() : [] });
  },
}));

// Keep the list current while the pane is open (and fill it as it opens).
let unsubscribe: (() => void) | null = null;
useMessagesStore.subscribe((state, prev) => {
  if (state.open === prev.open) return;
  unsubscribe?.();
  unsubscribe = null;
  if (!state.open) return;
  void state.refresh();
  unsubscribe = onNotificationsChanged(() => void useMessagesStore.getState().refresh());
});

export function attachmentLabel(mime: string): string {
  if (mime.startsWith('image/')) return 'Photo';
  if (mime.startsWith('video/')) return 'Video';
  if (mime.startsWith('audio/')) return 'Voice message';
  return 'Attachment';
}

/** Keep the notification's own picture for a queued message (the shade's copy is cleaned up when the notification goes). */
function keepIcon(uri: string | null, key: string): string | null {
  if (!uri) return null;
  try {
    const name = `msg-${key.replace(/[^a-z0-9]/gi, '_').slice(-60)}.png`;
    const target = new File(Paths.document, name);
    if (!target.exists) new File(uri).copySync(target);
    return target.uri;
  } catch {
    return uri;
  }
}

/** Queue a chat's latest message on the Reminders card (adding the card if needed). The notification stays, so tapping can open it. */
export function queueMessage(chat: NativeMessageNotification) {
  const last = chat.messages[chat.messages.length - 1];
  const item: QueuedMessage = {
    key: chat.key,
    packageName: chat.packageName,
    title: chat.title ?? chat.appLabel,
    text: last?.text || (last?.mime ? attachmentLabel(last.mime) : ''),
    iconUri: keepIcon(chat.iconUri, chat.key),
    at: Date.now(),
  };
  const store = useRootStore.getState();
  const card = store.cards.find((c) => c.type === 'messagereminders');
  if (!card) {
    store.addCard('messagereminders', { items: [item] });
    return;
  }
  const items = ((card.data.items as QueuedMessage[] | undefined) ?? []).filter((i) => i.key !== item.key);
  store.updateCardData(card.id, { items: [...items, item] });
}

/** Drop one reminder; the card goes when it's the last. */
export function removeQueued(cardId: string, key: string) {
  const store = useRootStore.getState();
  const card = store.cards.find((c) => c.id === cardId);
  if (!card) return;
  const all = (card.data.items as QueuedMessage[] | undefined) ?? [];
  const items = all.filter((i) => i.key !== key);
  const gone = all.find((i) => i.key === key)?.iconUri;
  try {
    if (gone?.includes('/msg-')) new File(gone).delete();
  } catch {
    // already gone
  }
  if (items.length === 0) store.removeCard(cardId, null);
  else store.updateCardData(cardId, { items });
}

/** Clear a chat from the pane and the shade. */
export function clearChat(key: string) {
  useMessagesStore.setState((s) => ({ chats: s.chats.filter((c) => c.key !== key) }));
  void dismissNotification(key);
}
