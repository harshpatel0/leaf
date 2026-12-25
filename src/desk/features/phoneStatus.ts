import type { DeskFeature } from '@/desk/feature';
import type { DeskPhoneStatus } from '@/desk/format';
import { onDeskPhone, watchPhone } from '@/native/desk';

let latest: DeskPhoneStatus | null = null;

/** Battery, network and so on. */
export const phoneStatus: DeskFeature = {
  watch: (changed) => {
    const stop = onDeskPhone((status) => {
      latest = status;
      changed();
    });
    watchPhone(true);
    return () => {
      watchPhone(false);
      stop();
      latest = null;
    };
  },
  join: (send) => {
    let told: DeskPhoneStatus | null = null;
    return () => {
      if (latest && latest !== told && send({ t: 'phone', status: latest })) told = latest;
    };
  },
};
