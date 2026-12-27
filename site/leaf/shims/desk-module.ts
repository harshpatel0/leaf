import { absent, nothing } from '../../../desktop/shims/none';

/** No computer is paired, so there's only this to stop. */
export default absent({ stop: nothing, start: nothing, copy: nothing });
