import { registerWebModule, NativeModule } from 'expo';

// LineartModule is not available on the web platform.
class LineartModule extends NativeModule<{}> {}

export default registerWebModule(LineartModule, 'LineartModule');
