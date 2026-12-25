import { absent, later, nothing } from './none';

export default absent({
  getPacks: later([]), remoteInfo: later(null), install: later(null), cancel: nothing, remove: later(undefined), search: later([]), pick: later(null),
});
