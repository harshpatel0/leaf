import { registerWebModule, NativeModule } from 'expo';

// NotificationsModule is not available on the web platform.
class NotificationsModule extends NativeModule<{}> {}

export default registerWebModule(NotificationsModule, 'NotificationsModule');
