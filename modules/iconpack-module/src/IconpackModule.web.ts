import { registerWebModule, NativeModule } from 'expo';

// IconpackModule is not available on the web platform.
class IconpackModule extends NativeModule<{}> {}

export default registerWebModule(IconpackModule, 'IconpackModule');
