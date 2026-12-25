import { registerWebModule, NativeModule } from 'expo';

// AppCardsModule is not available on the web platform.
class AppCardsModule extends NativeModule<{}> {}

export default registerWebModule(AppCardsModule, 'AppCardsModule');
