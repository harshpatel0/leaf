const path = require('path');

const { getDefaultConfig } = require('expo/metro-config');

const shims = path.join(__dirname, 'shims');
const file = (name) => ({ type: 'sourceFile', filePath: path.join(shims, name) });

// Leaf's own native modules, and the few libraries with no web version, are answered from shims/.
const STAND_INS = {
  '@/root/widgets/notes/NoteEditor': 'NoteEditor.tsx',
  '@/root/widgets/notes/exportNote': 'exportNote.ts',
  '@/root/widgets/notes/pdf': 'notePdf.ts',
  '@/root/widgets/notes/fontFile': 'fontFile.ts',
  '@/root/FullscreenPlace': 'FullscreenPlace.tsx',
  '@/showcase/Clip': 'Clip.tsx',
  '@/ui/Portal': 'Portal.tsx',
  '@/ui/Sheet': 'Sheet.tsx',
  '@/ui/toast': 'toast.ts',
  '@/external/carry': 'carry.ts',
  '@/external/pictureFile': 'pictureFile.ts',
  // What `Switch` from react-native becomes.
  'react-native-web/dist/exports/Switch': 'Switch.tsx',
  'expo-image': 'image.tsx',
  'expo-calendar': 'calendar.ts',
  'expo-location': 'location.ts',
  'expo-intent-launcher': 'intent-launcher.ts',
  'expo-linking': 'linking.ts',
  'expo-router': 'router.ts',
  'react-native-mmkv': 'mmkv.ts',
  'frost-module': 'frost-module.tsx',
  'react-native-launcher-kit': 'launcher-kit.ts',
  '@react-native-community/datetimepicker': 'datetimepicker.ts',
};

/** What babel.config.js makes of an imported icon. */
const ICONS = { lucide: path.join(__dirname, '../node_modules/lucide-react-native/dist/esm'), phosphor: path.join(__dirname, '../node_modules/phosphor-react-native/lib/module/icons') };

/** For LeafDesk, and for Leaf Installer (installer/), whose own folder is given. */
function configFor(folder) {
  const config = getDefaultConfig(folder);
  config.watchFolders = [...(config.watchFolders ?? []), path.join(__dirname, 'ui'), shims, path.join(__dirname, '..', 'src'), path.join(__dirname, '..', 'assets')];
  const resolve = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, name, platform) => {
    // A stand-in may build on what it stands in for.
    const inside = context.originModulePath.startsWith(shims);
    if (STAND_INS[name] && !inside) return file(STAND_INS[name]);
    if (/^[a-z-]+-module$/.test(name)) return file(`${name}.ts`);
    const [, set, icon] = /^one-icon\/(\w+)\/(.+)$/.exec(name) ?? [];
    if (icon) return { type: 'sourceFile', filePath: path.join(ICONS[set], icon) };
    return (resolve ?? context.resolveRequest)(context, name, platform);
  };
  return config;
}

module.exports = configFor(__dirname);
module.exports.configFor = configFor;
