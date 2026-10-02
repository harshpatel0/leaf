import { NativeModule, requireNativeModule } from 'expo';

declare class AssistantModule extends NativeModule<{}> {
  /**
   * Which of a fixed list of intents `question` is, and which of `entitiesJson` (a JSON array of
   * AssistantEntity) it names. Returns JSON (AssistantUnderstanding). On the phone, with no network.
   */
  understand(question: string, entitiesJson: string): string;
}

export default requireNativeModule<AssistantModule>('AssistantModule');
