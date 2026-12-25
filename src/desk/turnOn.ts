import { useDeskStore } from '@/desk/store';
import { startDesk, stopDesk } from '@/native/desk';
import { toast } from '@/ui/toast';

export const DESK_PROBLEM = {
  wifi: 'LeafDesk needs WiFi. It turns off when your phone leaves the network it was turned on in.',
  failed: 'LeafDesk couldn’t start. Try again.',
} as const;

/** Turns the WiFi connection on or off from outside the LeafDesk screen, and says how it went. */
export function toggleDesk(): void {
  if (useDeskStore.getState().on) {
    stopDesk();
    toast('LeafDesk is off');
    return;
  }
  const done = useDeskStore.subscribe(({ on, problem }) => {
    if (!on && !problem) return;
    done();
    toast(on ? 'LeafDesk is on' : DESK_PROBLEM[problem ?? 'failed'], !on);
  });
  startDesk();
}
