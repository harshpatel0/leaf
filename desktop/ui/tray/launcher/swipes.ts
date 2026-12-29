/**
 * A touchpad in Leaf. Two fingers sideways change page. Up and down scroll, as anywhere: once a page can't scroll further, carrying on
 * pulls (up for the pinned tiles, down for At a Glance). Three fingers pull from anywhere, where the system says (`swipe` events, features.ts).
 */
import { useEffect } from 'react';

import { PageId } from '@/consts/pages';
import { useMessagesStore } from '@/data/messagesStore';
import { useTrayAsk } from '@/data/pinnedStripStore';
import { useUiStore } from '@/data/uiStore';

const SIDEWAYS = 60;
const PAST_END = 140;
/** This long without the wheel turning, and the next turn is a new gesture: a touchpad keeps sending for a while after you let go. */
const QUIET_MS = 220;

export function turn(by: -1 | 1): void {
  const { currentPage, setCurrentPage } = useUiStore.getState();
  const next = Math.min(PageId.Drawer, Math.max(PageId.Root, currentPage + by)) as PageId;
  if (next !== currentPage) setCurrentPage(next);
}

export function pull(way: 'up' | 'down'): void {
  const glance = useMessagesStore.getState();
  const { up } = useTrayAsk.getState();
  if (way === 'up') {
    if (glance.open) return glance.setOpen(false);
    useUiStore.getState().setCurrentPage(PageId.Tiles);
    useTrayAsk.setState({ want: true });
  } else if (up && useUiStore.getState().currentPage === PageId.Tiles) {
    useTrayAsk.setState({ want: false });
  } else {
    glance.setOpen(true);
  }
}

/** Whether something between here and the window can still scroll that way. */
function canScroll(from: EventTarget | null, x: number, y: number): boolean {
  for (let at = from instanceof Element ? from : null; at; at = at.parentElement) {
    const style = getComputedStyle(at);
    const scrolls = (overflow: string) => overflow === 'auto' || overflow === 'scroll';
    if (y && scrolls(style.overflowY) && (y < 0 ? at.scrollTop > 0 : at.scrollTop + at.clientHeight < at.scrollHeight - 1)) return true;
    if (x && scrolls(style.overflowX) && (x < 0 ? at.scrollLeft > 0 : at.scrollLeft + at.clientWidth < at.scrollWidth - 1)) return true;
  }
  return false;
}

export function useSwipes(): void {
  useEffect(() => {
    let last = 0;
    let across = 0;
    let past = 0;
    /** One gesture does one thing. */
    let done = false;
    /** It began by scrolling the page, so reaching the end of it isn't a pull. */
    let scrolled = false;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      if (event.timeStamp - last > QUIET_MS) [across, past, done, scrolled] = [0, 0, false, false];
      last = event.timeStamp;
      const { deltaX: x, deltaY: y } = event;
      if (Math.abs(x) > Math.abs(y) * 1.4) {
        if (canScroll(event.target, x, 0)) return;
        // Or the web view takes it for going back.
        event.preventDefault();
        across += x;
        if (!done && Math.abs(across) > SIDEWAYS) {
          done = true;
          turn(across > 0 ? 1 : -1);
        }
        return;
      }
      if (canScroll(event.target, 0, y)) {
        scrolled = true;
        return;
      }
      past += y;
      if (done || scrolled || Math.abs(past) < PAST_END) return;
      done = true;
      pull(past > 0 ? 'up' : 'down');
    };
    window.addEventListener('wheel', wheel, { passive: false });
    return () => window.removeEventListener('wheel', wheel);
  }, []);
}
