import { registerWebModule, NativeModule } from 'expo';

// DictionaryModule is not available on the web platform.
class DictionaryModule extends NativeModule<{}> {}

export default registerWebModule(DictionaryModule, 'DictionaryModule');
