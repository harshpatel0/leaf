/** Card packs are kept, and their code run, on the phone only. A computer asks the phone for their cards. */
import { absent, later, now } from './none';

export default absent({ canRun: now(false), run: later(''), unzip: later([] as string[]) });
