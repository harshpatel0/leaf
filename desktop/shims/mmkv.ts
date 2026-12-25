/**
 * Leaf's saved data on a computer: held in memory only. What the phone sent is cached by the Rust side, encrypted, and
 * never in the web view's own storage.
 */
const saved = new Map<string, string>();

export function createMMKV() {
  return {
    getString: (key: string) => saved.get(key),
    set: (key: string, value: string) => void saved.set(key, value),
    remove: (key: string) => saved.delete(key),
    getAllKeys: () => [...saved.keys()],
  };
}
