import { create } from 'zustand';

import type { DeskFileRef } from '@/desk/format';

import { host } from '../../link/host';
import { tell } from '../../link/link';
import { nameOfRef, still } from '../../link/stills';
import type { Mouse } from '../../parts/mouse';

import { bringHere, problem } from './take';

/** Something of the phone's that's being dragged. */
export interface Load {
  label: string;
  /** What another app is given, if it's dropped on one. */
  files: DeskFileRef[];
  /** A picture for beside the mouse. */
  still?: DeskFileRef;
  /** Why it can't leave LeafDesk. */
  stays?: string;
  /** What letting go over a place in LeafDesk does (`dropOn` marks them). Null: nothing. `copying`: Ctrl is held. */
  onto?: (place: string, copying: boolean) => { words: string; drop: () => void } | null;
}

interface Drag {
  load: Load | null;
  x: number;
  y: number;
  /** The place it would go to, and what letting go does. */
  over: string | null;
  words: string | null;
  /** Past the window's edge. */
  outside: boolean;
}

const NONE: Drag = { load: null, x: 0, y: 0, over: null, words: null, outside: false };

export const useDrag = create<Drag>()(() => NONE);

/** Marks a View as somewhere to let go. The name is for the `onto` of what's dragged there. */
export const dropOn = (place: string): object => ({ dataSet: { drop: place } });

/** How far the mouse goes before it's more than a click. */
const FAR = 6;

/** Files dragged out lately and here already, by what they are, so the next time is at once. */
const here = new Map<string, number[]>();
const KEPT = 30;

async function fetched(files: DeskFileRef[]): Promise<number[]> {
  const key = files.map(nameOfRef).join('\n');
  const had = here.get(key);
  if (had) return had;
  const ids = await bringHere(files);
  if (ids.length === files.length) here.set(key, ids);
  if (here.size > KEPT) here.delete(here.keys().next().value as string);
  return ids;
}

/** What's on the phone may have changed since. */
export const forgetFetched = (): void => here.clear();

const PICTURE = 96;
/** It isn't worth holding up the drag for. */
const soon = () => new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 200));

/** A small PNG in base64, for the system to draw beside the mouse. */
async function pictureOf(what: DeskFileRef): Promise<string | undefined> {
  const image = new Image();
  image.src = await still(what, 320);
  await image.decode();
  const scale = PICTURE / Math.max(image.width, image.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png').split(',')[1];
}

/**
 * For a View's `onPointerDown`: drags what `make` gives once the mouse has gone far enough. Inside the window it's drawn by LeafDesk (Dragged.tsx).
 * Past its edge the file is brought here, and then the system takes over the drag, so that any app can have it. The browser's own dragging can do
 * neither: it doesn't work inside a window that takes files, and only knows of files that are already here.
 */
export const dragging = (make: () => Load | null) => (event: Mouse) => {
  const { clientX, clientY, button, pointerId, pointerType } = event.nativeEvent as PointerEvent;
  if (button !== 0 || pointerType !== 'mouse' || useDrag.getState().load) return;
  let load: Load | null = null;
  let over = true;
  let drop: (() => void) | null = null;
  /** Null until it's been asked for. */
  let ready: 'coming' | number[] | null = null;
  let picture: Promise<string | undefined> = Promise.resolve(undefined);

  const finish = () => {
    over = false;
    for (const [name, hear] of Object.entries(hears)) window.removeEventListener(name, hear as EventListener, true);
    document.body.style.userSelect = '';
    useDrag.setState(NONE);
  };

  /** The system has the drag from here on. */
  const leave = async (ids: number[]) => {
    finish();
    try {
      await host.call('drag_files', { ids, picture: await Promise.race([picture, soon()]) });
    } catch (e) {
      forgetFetched();
      problem(e);
    }
  };

  const fetch = async ({ files }: Load) => {
    ready = 'coming';
    try {
      const ids = await fetched(files);
      if (ids.length === 0) throw new Error('That didn’t come from your phone');
      ready = ids;
      if (over && useDrag.getState().outside) await leave(ids);
    } catch (e) {
      if (over) finish();
      problem(e);
    }
  };

  const look = (x: number, y: number, copying: boolean) => {
    if (!load) return;
    const outside = x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight;
    const place = outside ? null : (document.elementFromPoint(x, y)?.closest('[data-drop]')?.getAttribute('data-drop') ?? null);
    const does = place === null ? null : (load.onto?.(place, copying) ?? null);
    drop = does?.drop ?? null;
    useDrag.setState({ load, x, y, outside, over: does ? place : null, words: does?.words ?? null });
    if (!outside || load.stays) return;
    if (ready === null) void fetch(load);
    else if (ready !== 'coming') void leave(ready);
  };

  const hears = {
    pointermove: (moved: PointerEvent) => {
      // Let go where LeafDesk couldn't hear it.
      if (moved.buttons === 0) return finish();
      if (!load) {
        if (Math.hypot(moved.clientX - clientX, moved.clientY - clientY) < FAR) return;
        load = make();
        if (!load) return finish();
        if (load.still) picture = pictureOf(load.still).catch(() => undefined);
        // Goes on hearing the mouse outside the window.
        document.documentElement.setPointerCapture(pointerId);
        document.body.style.userSelect = 'none';
      }
      look(moved.clientX, moved.clientY, moved.ctrlKey || moved.metaKey);
    },
    pointerup: () => {
      const { outside } = useDrag.getState();
      const [was, does] = [load, drop];
      finish();
      if (!was) return;
      // Letting go isn't a click on what's there.
      const swallow = (click: Event) => click.stopPropagation();
      window.addEventListener('click', swallow, true);
      setTimeout(() => window.removeEventListener('click', swallow, true));
      if (!outside) does?.();
      else if (was.stays) tell(was.stays);
      else tell('It was still on its way from your phone. Drag it out again once it’s here.');
    },
    pointercancel: finish,
    keydown: (key: KeyboardEvent) => {
      if (!load) return;
      key.stopPropagation();
      if (key.key === 'Escape') finish();
      else if (key.key === 'Control' || key.key === 'Meta') look(useDrag.getState().x, useDrag.getState().y, true);
    },
    keyup: (key: KeyboardEvent) => {
      if (load && (key.key === 'Control' || key.key === 'Meta')) look(useDrag.getState().x, useDrag.getState().y, false);
    },
    // The browser's own, of a picture.
    dragstart: (start: Event) => start.preventDefault(),
  };
  for (const [name, hear] of Object.entries(hears)) window.addEventListener(name, hear as EventListener, true);
};
