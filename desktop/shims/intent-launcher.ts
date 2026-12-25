import { tell } from '../ui/link/link';

/** Android's own screens are on the phone. */
export const startActivityAsync = async () => {
  tell('That’s a setting on your phone.');
  return { resultCode: 0 };
};
export const ActivityAction = new Proxy({}, { get: (_, name) => String(name) });
export const ResultCode = { Success: -1, Canceled: 0, FirstUser: 1 };
