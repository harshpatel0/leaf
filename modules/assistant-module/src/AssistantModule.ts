import { NativeModule, requireNativeModule } from 'expo';

declare class AssistantModule extends NativeModule<{}> {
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
