import { absent, later, nothing } from './none';

/** Cards from other apps on the phone come with what the phone sends, not from here. */
export default absent({ list: later([]), ask: later(null), copyPicture: later(false), watch: nothing });
