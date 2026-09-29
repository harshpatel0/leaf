import { registerWebModule, NativeModule } from 'expo';

// TransitModule is not available on the web platform.
class TransitModule extends NativeModule<{}> {}

export default registerWebModule(TransitModule, 'TransitModule');
