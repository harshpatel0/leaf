import { metroLook } from '@/interface/metro/look';
import { ratioLook } from '@/interface/ratio/look';
import type { InterfaceId, InterfaceLook } from '@/interface/types';

/** Every interface style's look. Its components are in `registry.tsx`. */
export const LOOKS: Record<InterfaceId, InterfaceLook> = {
  ratio: ratioLook,
  metro: metroLook,
};

export const INTERFACE_ORDER: InterfaceId[] = ['ratio', 'metro'];
