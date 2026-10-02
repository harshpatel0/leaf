import { registerWebModule, NativeModule } from 'expo';

// AssistantModule is not available on the web platform.
class AssistantModule extends NativeModule<{}> {}

export default registerWebModule(AssistantModule, 'AssistantModule');
