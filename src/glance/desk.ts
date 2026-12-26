import { ClipboardCopy, Monitor } from 'lucide-react-native';

import { looksSecret } from '@/desk/secret';
import type { DeskActivity, Moving } from '@/desk/activity';
import type { GlanceItem } from '@/glance/sources';
import type { DeskStatus } from '@/native/desk';

/** LeafDesk's items, by how pressing they are. */
export interface DeskItems {
  /** It wants an answer, or files are on their way. */
  first: GlanceItem[];
  /** Text copied on a computer. */
  copied: GlanceItem[];
  /** Who's connected, and what they last did. */
  running: GlanceItem[];
}

export const NO_DESK: DeskItems = { first: [], copied: [], running: [] };

interface Actions {
  /** LeafDesk's own screen. */
  open: () => void;
  turnOff: () => void;
  copy: (text: string) => void;
  visit: (url: string) => void;
}

const WAY = { cable: 'Connected by cable', wifi: 'Connected', direct: 'Connected over WiFi Direct', bluetooth: 'Connected over Bluetooth' } as const;

const COPIED_MS = 10 * 60_000;
const LINK = /^https?:\/\/\S+$/i;

function movingWords(files: Moving[]): { text: string; progress?: number } {
  const size = files.reduce((sum, file) => sum + file.size, 0);
  const progress = size > 0 ? Math.min(1, files.reduce((sum, file) => sum + file.done, 0) / size) : undefined;
  const what = files.length === 1 ? files[0].name : `${files.length} files`;
  const how = files.every((file) => file.sending) ? 'Sending' : files.some((file) => file.sending) ? 'Moving' : 'Receiving';
  return { text: `${how} ${what}${progress === undefined ? '' : `, ${Math.round(progress * 100)}%`}`, progress };
}

const VIEWS = { phone: 'Phone view is open', desktop: 'Desktop view is open', app: 'Some of your apps are open there' };

/** What LeafDesk has for At a Glance: that it's on, who's connected, what they're doing, and what was copied there. */
export function deskGlance({ on, computers, directState }: DeskStatus, { since, did, moving, screens, copied }: DeskActivity, now: number, { open, turnOff, copy, visit }: Actions): DeskItems {
  const items: DeskItems = { first: [], copied: [], running: [] };
  const base = { source: 'desk' as const, Icon: Monitor, onPress: open };
  const done = on ? { label: 'Turn off LeafDesk', run: turnOff } : undefined;

  for (const { id, name, files, wantsWifi, connected, way } of computers) {
    if (files === 'asking') items.first.push({ ...base, id: `desk:files:${id}`, title: `Let ${name} use your files?`, text: 'Tap to answer', pressLabel: 'Answer' });
    if (wantsWifi) items.first.push({ ...base, id: `desk:wifi:${id}`, title: `${name} wants to use WiFi`, text: 'It’s faster than Bluetooth', pressLabel: 'Answer' });
    if (!connected) continue;
    const onTheWay = Object.values(moving[id] ?? {});
    // Swiped away, it's back when it does something else, not for each step of the same thing.
    const item = { ...base, id: `desk:${id}`, title: name, time: did[id]?.at ?? since[id], done };
    const sig = (doing: string) => `desk:${id}|${since[id]}|${doing}`;
    if (onTheWay.length > 0) items.first.push({ ...item, ...movingWords(onTheWay), sig: sig('moving') });
    else if (directState === 'opening' && way === 'bluetooth') items.running.push({ ...item, text: 'Opening WiFi Direct', sig: sig('direct') });
    else if (screens[id]) items.running.push({ ...item, text: VIEWS[screens[id]], sig: sig(screens[id]) });
    else items.running.push({ ...item, text: did[id]?.text ?? (way ? WAY[way] : 'Connected'), sig: sig(did[id]?.text ?? '') });
  }
  if (on && !computers.some((computer) => computer.connected)) items.running.push({ ...base, id: 'desk:on', title: 'LeafDesk is on', text: 'Waiting for your computer', done });

  if (copied && now - copied.at < COPIED_MS) {
    const { text, from, at } = copied;
    const words = text.trim();
    items.copied.push({
      id: `desk:copied:${at}`,
      source: 'desk',
      title: looksSecret(words) ? '••••••••' : words.replace(/\s+/g, ' ').slice(0, 200),
      text: `Copied on ${from}`,
      Icon: ClipboardCopy,
      time: at,
      onPress: () => copy(text),
      pressLabel: 'Copy again',
      done: LINK.test(words) ? { label: 'Open link', run: () => visit(words) } : undefined,
    });
  }
  return items;
}
