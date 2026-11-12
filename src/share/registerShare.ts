import { AppRegistry } from 'react-native';

import { ShareRoot } from '@/share/ShareRoot';

// ShareActivity (native) starts the "LeafShare" component: the Save to Leaf sheet over the app you shared from.
AppRegistry.registerComponent('LeafShare', () => ShareRoot);
