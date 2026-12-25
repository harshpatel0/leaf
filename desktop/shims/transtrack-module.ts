import { absent, later, now } from './none';

export default absent({ read: later({ state: 'missing', json: null }), act: later({ state: 'missing', json: null }), open: now(false) });
