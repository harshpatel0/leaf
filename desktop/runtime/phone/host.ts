import type { PhoneHost } from '../bridge';

/** The window around the phone. */
export const host = (): PhoneHost => (window.parent as unknown as { runtimeHost: PhoneHost }).runtimeHost;
