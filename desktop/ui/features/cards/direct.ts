/** Addresses of the servers this computer may ask by itself, as the phone last said. */
let direct = new Set<string>();

export const setDirect = (urls: string[]): void => void (direct = new Set(urls));
export const isDirect = (url: string): boolean => direct.has(url);
