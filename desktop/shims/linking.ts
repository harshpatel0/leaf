import { host } from '../ui/link/host';

/** Links open in the computer's own browser. */
export const openURL = async (url: string): Promise<true> => {
  await host.call('open_link', { url });
  return true;
};
