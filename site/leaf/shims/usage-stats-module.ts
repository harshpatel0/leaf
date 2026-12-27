import { later } from '../../../desktop/shims/none';
import { MINUTES } from '../made/apps';
import { native } from '../made/changes';

/** Today's minutes; before today, that and more like it. */
export default native({
  hasUsageAccess: later(true),
  getUsageMinutes: async (names: string[], since: number) => {
    const days = Math.max(1, Math.round((Date.now() - since) / 86_400_000));
    return Object.fromEntries(names.map((name) => [name, (MINUTES[name] ?? 0) * days]));
  },
});
