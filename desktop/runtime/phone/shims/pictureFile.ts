import { host } from '../host';

export const download = (_server: string, src: string): Promise<string | null> => host().picture(src).catch(() => null);
