import { deskCopied } from '@/desk/activity';
import type { DeskFeature } from '@/desk/feature';
import { looksSecret } from '@/desk/secret';
import { useDeskStore } from '@/desk/store';
import { copyFromDesk, onPhoneCopied, shareCopies } from '@/native/desk';

let latest = { text: '' };

/** Text copied on either side. */
export const clipboard: DeskFeature = {
  permission: 'clipboard',
  watch: (changed) => {
    const stop = onPhoneCopied((text) => {
      latest = { text };
      changed();
    });
    shareCopies(true);
    return () => {
      shareCopies(false);
      stop();
    };
  },
  join: (send) => {
    // What was copied before it connected isn't sent.
    let told = latest;
    return () => {
      if (latest !== told && send({ t: 'clip', text: latest.text })) told = latest;
    };
  },
  hear: {
    clip: ({ text }, { id }) => {
      if (typeof text !== 'string' || !text.trim()) return;
      copyFromDesk(text, looksSecret(text.trim()));
      deskCopied(useDeskStore.getState().computers.find((computer) => computer.id === id)?.name ?? 'your computer', text);
    },
  },
};
