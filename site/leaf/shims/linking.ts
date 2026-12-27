import { pkg } from '../made/apps';
import { launch } from '../phone/launch';

/** Links open in the made-up browser. */
export const openURL = async (_: string): Promise<true> => (launch(pkg('Chrome')), true);
export const canOpenURL = async () => true;
