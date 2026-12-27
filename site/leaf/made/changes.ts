/** Who wants to know when something made up is different. */
const listeners = new Map<string, Set<() => void>>();

export const changed = (what: string): void => listeners.get(what)?.forEach((one) => one());

/** A native module: its answers, and listening for what changes. */
export const native = <T extends object>(answers: T) => ({
  addListener(what: string, listener: () => void) {
    const all = listeners.get(what) ?? new Set();
    listeners.set(what, all.add(listener));
    return { remove: () => void all.delete(listener) };
  },
  removeListener() {},
  removeAllListeners() {},
  ...answers,
});
