import { NativeModule, requireNativeModule } from 'expo';

export type AssistantEvents = {
  onVoiceResult: (event: { text: string; final: boolean }) => void;
  onVoiceEnd: () => void;
  onVoiceError: (event: { code: number }) => void;
};

declare class AssistantModule extends NativeModule<AssistantEvents> {
  /** Whether this phone can recognise speech without the network (Android 13+ with an on-device speech pack). */
  voiceAvailable(): boolean;
  /** Starts listening on-device (the microphone permission must be granted); results arrive as `onVoiceResult` events. True when it started. */
  startListening(language: string): boolean;
  /** Stops listening and lets it finish what it heard. */
  stopListening(): boolean;
  /** Stops listening and discards what it heard. */
  cancelListening(): boolean;
  /**
   * Which of a fixed list of intents `question` is, and which of `entitiesJson` (a JSON array of
   * AssistantEntity) it names. Returns JSON (AssistantUnderstanding). On the phone, with no network.
   */
  understand(question: string, entitiesJson: string): string;
  /** JSON `{shipped, unpacked, loaded}`: bytes of the embedding model this build carries (0 = none), whether it's unpacked, whether it's loaded. */
  embeddingState(): string;
  /** Unpacks the embedding model from the app (if needed) and loads it. True when it's ready. */
  enableEmbedding(): boolean;
  /** Forgets the embedding model and deletes the unpacked copy. */
  disableEmbedding(): boolean;
}

export default requireNativeModule<AssistantModule>('AssistantModule');
