import { absent, later, nothing } from './none';
import { call } from './phone';

const onYourPhone = async () => {
  throw new Error('Dictionaries are downloaded on your phone');
};

/** Words are looked up in the dictionaries on the phone. */
export default absent({
  getPacks: () => call('dictionary.packs'), remoteInfo: later(null), install: onYourPhone, cancel: nothing, remove: onYourPhone,
  search: (language: string, query: string, limit: number) => call('dictionary.search', language, query, limit),
  pick: (language: string, seed: number, explicit: boolean) => call('dictionary.pick', language, seed, explicit),
});
