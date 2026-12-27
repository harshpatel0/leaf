import { native } from '../made/changes';

/** The app isn't on this phone. */
const missing = { state: 'missing', json: null };
export default native({ read: async () => missing, act: async () => missing, open: () => false });
