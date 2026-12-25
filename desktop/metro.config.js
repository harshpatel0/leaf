const path = require('path');

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const shims = path.join(__dirname, 'shims');
const file = (name) => ({ type: 'sourceFile', filePath: path.join(shims, name) });

// Leaf's own native modules, and the few libraries with no web version, are answered from shims/.
const STAND_INS = {
  '@/root/widgets/notes/NoteEditor': 'NoteEditor.tsx',
  '@/ui/Portal': 'Portal.tsx',
  '@/ui/toast': 'toast.ts',
  '@/external/carry': 'carry.ts',
  '@/external/pictureFile': 'pictureFile.ts',
  'expo-linking': 'linking.ts',
  'react-native-mmkv': 'mmkv.ts',
  'frost-module': 'frost-module.tsx',
  'react-native-launcher-kit': 'launcher-kit.ts',
  '@react-native-community/datetimepicker': 'datetimepicker.ts',
};

config.watchFolders = [...(config.watchFolders ?? []), path.join(__dirname, '..', 'src'), path.join(__dirname, '..', 'assets')];
const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  if (STAND_INS[name]) return file(STAND_INS[name]);
  if (/^[a-z-]+-module$/.test(name)) return file(`${name}.ts`);
  return (resolve ?? context.resolveRequest)(context, name, platform);
};

module.exports = config;
