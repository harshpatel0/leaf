import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { resetPullDownVeil } from '@/assistant/PullDownInvoke';
import { useMessagesStore } from '@/data/messagesStore';

/**
 * One place that answers "Leaf just came back (from another app, the shade, a dialog): is what is drawn what the JS state says?"
 *
 * Why it is needed: several bits of UI only reach their resting state through an animation-completion callback (the pager's
 * spring -> `settledPage`, the At a Glance veil's close -> unmount, the assistant pull-down's sweep -> `dropping = 0`). When Leaf is
 * paused mid-animation the UI thread stops and those callbacks never run, so on return the page, the bottom bar mode (which follows
 * `nearPage`), blur and the veils are left half-way: shown without content, or sitting over the page and not taking touches.
 *
 * Fires on AppState `active` (back from another app) and `focus` (window focus regained, e.g. after the notification shade or a
 * system dialog, when the app never went to `background`). Every reconciler must be idempotent and cheap: it can run twice per return.
 */
type Resume = (from: 'active' | 'focus') => void;
const listeners = new Set<Resume>();
let started = false;

function run(from: 'active' | 'focus') {
  for (const fn of [...listeners]) {
    try {
      fn(from);
    } catch {
      // One reconciler failing must not stop the others.
    }
  }
}

function start() {
  if (started) return;
  started = true;
  AppState.addEventListener('change', (state) => {
    if (state === 'active') run('active');
  });
  // Android only: the window regained focus (AppState can stay 'active' across a shade pull or dialog).
  AppState.addEventListener('focus', () => run('focus'));
}

/** Runs `fn` on every return to Leaf (the latest `fn` is used; no need to memoise it). */
export function useOnResume(fn: Resume) {
  // `from` is 'active' after the app really was away, 'focus' after a brief loss of window focus (shade, dialog).
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    start();
    const call: Resume = (from) => ref.current(from);
    listeners.add(call);
    return () => {
      listeners.delete(call);
    };
  }, []);
}

/**
 * Mounted once from the layout. Resets the app-wide, non-visual flags that an interrupted gesture can leave set. The pager,
 * At a Glance pane and Tiles each reconcile their own shared values through `useOnResume` (they own the values).
 */
export function usePageResume() {
  useOnResume((from) => {
    // A pull of the At a Glance veil that never got its release leaves `pulling` set, which stops the pane drawing or taking touches.
    if (useMessagesStore.getState().pulling) useMessagesStore.getState().setPulling(false);
    // The assistant's pull-down veil, if a sweep was cut off.
    if (from === 'active') resetPullDownVeil();
  });
}
