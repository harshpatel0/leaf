import { metroParts } from '@/interface/metro';
import { ratioParts } from '@/interface/ratio';
import type { InterfaceId, InterfaceParts } from '@/interface/types';

/**
 * Every interface style's components. Kept apart from `looks.ts` because these import the whole UI: only the app
 * shell (routes, layout, sheets, the drag layer) may import this file, never something a page is built from.
 */
export const INTERFACES: Record<InterfaceId, InterfaceParts> = {
  ratio: ratioParts,
  metro: metroParts,
};
