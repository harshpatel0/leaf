import { registerWebModule, NativeModule } from 'expo';

import type { AppsModuleEvents } from './AppsModule.types';

// AppsModule is not available on the web platform.
class AppsModule extends NativeModule<AppsModuleEvents> {}

export default registerWebModule(AppsModule, 'AppsModule');
