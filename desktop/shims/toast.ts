import { tell } from '../ui/link/link';

/** Leaf's short messages, as the window's own notice. */
export const toast = (message: string): void => tell(message);
