/** In place of src/external/carry.ts: the window Leaf is in has the server or the pack, so every question goes to it. */
import { AskError, type LeafRequest, type Route } from '@/external/question';

import { host } from '../host';

export async function carry(_source: string, route: Route | null, request: LeafRequest): Promise<string> {
  try {
    return await host().carry(route, request);
  } catch (e) {
    // Its own AskError is the window's, not this one.
    throw new AskError(e instanceof Error ? e.message : String(e));
  }
}
