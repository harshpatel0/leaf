import { registerWebModule, NativeModule } from 'expo';

// DeskModule is not available on the web platform.
class DeskModule extends NativeModule<{}> {}

export default registerWebModule(DeskModule, 'DeskModule');
