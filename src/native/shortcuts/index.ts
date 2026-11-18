import ShortcutsModule from 'shortcuts-module';
import type { NativeShortcut } from 'shortcuts-module';

export type { NativeShortcut };

/**
 * Sole app-level entry point for the shortcuts-module native calls - nothing
 * outside `src/native/**` should import `shortcuts-module` directly. This is
 * also the single cache of shortcut data (see AppShortcut duplication in the
 * rewrite audit - there must only ever be one).
 */
/** Apps change their dynamic shortcuts (recent chats…) - refetch after a few minutes. */
const CACHE_MS = 5 * 60 * 1000;
const shortcutsCache = new Map<string, { at: number; shortcuts: NativeShortcut[] }>();

export async function getAppShortcuts(packageName: string): Promise<NativeShortcut[]> {
  // Not a package (a `web:` web app, a `sc:` tile): it has no shortcuts of its own.
  if (packageName.includes(':')) return [];
  const cached = shortcutsCache.get(packageName);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.shortcuts;

  const shortcuts = await ShortcutsModule.getShortcuts(packageName);
  shortcutsCache.set(packageName, { at: Date.now(), shortcuts });
  return shortcuts;
}

export function getAllShortcuts(): Promise<NativeShortcut[]> {
  return ShortcutsModule.getAllShortcuts();
}

export function hasShortcutHostPermission(): Promise<boolean> {
  return ShortcutsModule.hasShortcutHostPermission();
}

export function launchShortcut(packageName: string, shortcutId: string): Promise<boolean> {
  return ShortcutsModule.launchShortcut(packageName, shortcutId);
}

/** Tells Android which of the package's shortcuts Leaf holds as tiles. No-op on builds from before this existed. */
export async function setPinnedShortcuts(packageName: string, shortcutIds: string[]): Promise<void> {
  if (typeof ShortcutsModule.setPinnedShortcuts !== 'function') return;
  await ShortcutsModule.setPinnedShortcuts(packageName, shortcutIds).catch(() => false);
}
