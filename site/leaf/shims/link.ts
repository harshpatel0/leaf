/** What the stand-ins ask the phone for, answered with things made up. */
import { answer } from '../made/answers';
import { say } from '../phone/launch';

export const connected = () => true;
/** LeafDesk's own words for a thing that opens on the phone: here you can see that it did. */
export const tell = (words: string): void => {
  if (!words.startsWith('Opened on')) say(words);
};
export const ask = async (_: 'call', { name, args }: { name: string; args: unknown[] }): Promise<unknown> => answer(name, args);
