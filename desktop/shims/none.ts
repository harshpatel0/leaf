/** What a phone-only native module answers on a computer: nothing, politely, so the card code that asks carries on. */
const listen = { addListener: () => ({ remove() {} }), removeListener() {}, removeAllListeners() {} };

export function absent<T extends object>(answers: T): T & typeof listen {
  return { ...listen, ...answers };
}

export const later = <T,>(value: T) => async (): Promise<T> => value;
export const now = <T,>(value: T) => (): T => value;
export const nothing = (): void => {};
