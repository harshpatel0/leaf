import DeskModule, { type DeskComputer, type DeskMessage, type DeskStatus } from 'desk-module';

export type { DeskComputer, DeskMessage, DeskStatus };

/**
 * Sole app-level entry point for the desk-module native calls - nothing
 * outside `src/native/**` should import `desk-module` directly.
 */
export const deskStatus = (): DeskStatus => DeskModule.status();
export const startDesk = (): void => DeskModule.start();
export const stopDesk = (): void => DeskModule.stop();
export const pairDesk = (key: string, secret: string, canEdit: boolean): boolean => DeskModule.pair(key, secret, canEdit);
export const cancelDeskPairing = (): void => DeskModule.cancelPairing();
export const setDeskCanEdit = (id: string, canEdit: boolean): void => DeskModule.setCanEdit(id, canEdit);
export const unpairDesk = (id: string): void => DeskModule.unpair(id);
/** False when that computer isn't connected. */
export const sendToDesk = (id: string, json: string): boolean => DeskModule.send(id, json);

export function onDeskStatus(listener: (status: DeskStatus) => void): () => void {
  const subscription = DeskModule.addListener('onStatus', listener);
  return () => subscription.remove();
}

export function onDeskMessage(listener: (message: DeskMessage) => void): () => void {
  const subscription = DeskModule.addListener('onMessage', listener);
  return () => subscription.remove();
}
