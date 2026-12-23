import { registerWebModule, NativeModule } from 'expo';

// TransTrackModule is not available on the web platform.
class TransTrackModule extends NativeModule<{}> {}

export default registerWebModule(TransTrackModule, 'TransTrackModule');
