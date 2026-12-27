const fs = require('fs');
const path = require('path');

require('./phrases');
const { configFor } = require('../../desktop/metro.config');

const config = configFor(__dirname);
const shims = path.join(__dirname, 'shims');
const file = (filePath) => ({ type: 'sourceFile', filePath });
const mine = new Map(fs.readdirSync(shims).map((name) => [name.replace(/\.tsx?$/, ''), path.join(shims, name)]));

/** Where the phone on the website differs from LeafDesk: nothing real is on the other end, and it's a whole phone. */
const OWN = { '@/root/FullscreenPlace': 'FullscreenPlace', '@/ui/toast': 'toast', 'expo-router': 'router', 'expo-linking': 'linking', '@/root/widgets/gps/GpsMap': 'GpsMap' };
/** What LeafDesk stands in for that a phone does itself. */
const REAL = { '@/ui/Sheet': '../../src/ui/Sheet.tsx' };

const { resolveRequest } = config.resolver;
config.resolver.resolveRequest = (context, name, platform) => {
  const own = mine.get(OWN[name] ?? (name.endsWith('-module') ? name : ''));
  if (own) return file(own);
  if (name.startsWith('glyph/')) return file(path.join(__dirname, '../../node_modules/lucide-react-native/dist/esm/icons', `${name.slice(6)}.mjs`));
  if (REAL[name]) return file(path.join(__dirname, REAL[name]));
  if (name === 'expo-image') return context.resolveRequest(context, name, platform);
  if (/\/link\/link$/.test(name)) return file(mine.get('link'));
  return resolveRequest(context, name, platform);
};
module.exports = config;
