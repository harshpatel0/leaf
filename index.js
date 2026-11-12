// App entry. "LeafShare" (the Save to Leaf window, ShareActivity) must be registered before anything else runs: when
// Leaf is not running, a share starts that window alone, without ever loading the launcher's own screens.
import './src/share/registerShare';

import 'expo-router/entry';
