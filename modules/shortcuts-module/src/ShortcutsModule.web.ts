import { registerWebModule, NativeModule } from 'expo';

// ShortcutsModule is not available on the web platform.
class ShortcutsModule extends NativeModule<{}> {}

export default registerWebModule(ShortcutsModule, 'ShortcutsModule');
