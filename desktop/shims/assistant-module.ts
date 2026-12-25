import { absent, now } from './none';

export default absent({
  voiceAvailable: now(false), startListening: now(false), stopListening: now(false), cancelListening: now(false),
  understand: now('null'), embeddingState: now('null'), enableEmbedding: now(false), disableEmbedding: now(false),
});
