/**
 * A touchpad in Leaf. Two fingers sideways change page. Up and down scroll, as anywhere. Where nothing scrolls, the bars, they pull:
 * up over the bottom one for the pinned tiles, down over the top one for At a Glance and then Leaf Assistant. So does carrying on once
 * a page can't scroll further. Three fingers pull from anywhere, where Windows isn't using them (`swipe` events, features.ts).
 */
import { useEffect } from 'react';

import { PageId } from '@/consts/pages';
import { useMessagesStore } from '@/data/messagesStore';
import { useTrayAsk } from '@/data/pinnedStripStore';
import { useUiStore } from '@/data/uiStore';

import { useAssistant } from '../../features/assistant';
import { usePrefs } from '../../link/prefs';

import { startsGesture, trace } from './gesture';

const SIDEWAYS = 60;
const PAST_END = 140;
/** Over a bar there's nothing to scroll, so it takes less. */
const ON_BAR = 40;
/** And from the top one, this far for Leaf Assistant. */
const FURTHER = 600;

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

/** Marks what a swipe up or down pulls from. */
export const pullsFrom = (way: 'up' | 'down') => ({ dataSet: { pull: way } }) as object;

const swipe = trace();
/** Fingers came down on the touchpad (features.ts): what turns the wheel from here is theirs, not the last swipe's glide. */
export const fingersDown = (): void => void (swipe.fingers = true);

const barAt = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('[data-pull]')?.dataset.pull : undefined);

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
    let across = 0;
    let past = 0;
    /** One gesture does one thing. */
    let done = false;
    /** It began by scrolling the page, so reaching the end of it isn't a pull. */
    let scrolled = false;
    let further = false;
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      const { deltaX: x, deltaY: y } = event;
      if (startsGesture(swipe, x, y, event.timeStamp, done || scrolled)) [across, past, done, scrolled, further] = [0, 0, false, false, false];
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
      const bar = barAt(event.target);
      if (bar === 'up') {
        if (done || Math.abs(past) < ON_BAR) return;
        done = true;
        if (past > 0) pull('up');
        else useTrayAsk.setState({ want: false });
        return;
      }
      if (bar === 'down') {
        const { trayPull } = usePrefs.getState();
        if (trayPull === 'off') return;
        if (!done && past < -ON_BAR) {
          done = true;
          useMessagesStore.getState().setOpen(true);
        }
        if (trayPull === 'assistant' && !further && past < -FURTHER) {
          further = true;
          useMessagesStore.getState().setOpen(false);
          useAssistant.setState({ open: true });
        }
        return;
      }
      if (done || scrolled || Math.abs(past) < PAST_END) return;
      done = true;
      pull(past > 0 ? 'up' : 'down');
    };
    window.addEventListener('wheel', wheel, { passive: false });
    return () => window.removeEventListener('wheel', wheel);
  }, []);
}
