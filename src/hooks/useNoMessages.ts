import { useState } from 'react';

import { useUiStore } from '@/data/uiStore';

/** Shown when there's nothing to read. */
const NO_MESSAGES = [
  'Nobody’s talking to you. Enjoy it.',
  'Inbox zero, but make it social.',
  'Not a peep.',
  'All quiet on the group chat front.',
  'Your phone is being suspiciously peaceful.',
  'Nobody needs you right now. Rare. Treasure it.',
  'Zero messages. The group chat must be asleep.',
  'No one’s replying because no one’s asking. Bliss.',
  'Even the spam is taking a break.',
  'Nobody is typing...',
  'Is your phone working?',
  'You’ve replied to everyone. Terrifyingly efficient.',
  'Nothing to answer, nobody to ignore.',
  'No messages. Plausible deniability is intact.',
  'Nothing new. Check back when someone remembers you exist.',
  'No messages. Maybe stop using Excel as a messaging app and try an actual one.',
  '“You’ve got mail,” said no one. Not today.',
];

/** Only when Settings allows: these poke at you a little. */
const CHEEKY_NO_MESSAGES = [
  'No messages. Either you’re very chill or very unpopular. We won’t say which.',
  'Your friends are busy living, apparently.',
];

/** One of them, for as long as what shows it is there. */
export function useNoMessages(): string {
  const cheeky = useUiStore((state) => state.cheekyEmpty);
  const [roll] = useState(() => Math.random());
  const pool = cheeky ? [...NO_MESSAGES, ...CHEEKY_NO_MESSAGES] : NO_MESSAGES;
  return pool[Math.floor(roll * pool.length)];
}
