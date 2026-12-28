const fs = require('fs');
const path = require('path');

require('./phrases');
require('./icons');
const { configFor } = require('../../desktop/metro.config');

const shims = path.join(__dirname, 'shims');
const file = (filePath) => ({ type: 'sourceFile', filePath });
const mine = new Map(fs.readdirSync(shims).map((name) => [name.replace(/\.tsx?$/, ''), path.join(shims, name)]));

/** Where the phone on the website differs from LeafDesk: nothing real is on the other end, and it's a whole phone. */
const OWN = { '@/root/FullscreenPlace': 'FullscreenPlace', '@/ui/toast': 'toast', 'expo-router': 'router', 'expo-linking': 'linking', '@/root/widgets/gps/GpsMap': 'GpsMap' };
/** What LeafDesk stands in for that a phone does itself. */
const REAL = { '@/ui/Sheet': '../../src/ui/Sheet.tsx' };

/** What babel.config.js makes of an imported icon. */
const ICONS = { lucide: path.join(__dirname, '../../node_modules/lucide-react-native/dist/esm'), phosphor: path.join(__dirname, '../../node_modules/phosphor-react-native/lib/module/icons') };

/** For the website's phone, and for Leaf Runtime's (desktop/runtime/phone), whose folder and own stand-ins are given. */
function leafFor(folder, extra = {}) {
  const config = configFor(folder);
  const { resolveRequest } = config.resolver;
  config.resolver.resolveRequest = (context, name, platform) => {
    if (extra[name]) return file(extra[name]);
    const own = mine.get(OWN[name] ?? (name.endsWith('-module') ? name : ''));
    if (own) return file(own);
    const [, set, icon] = /^one-icon\/(\w+)\/(.+)$/.exec(name) ?? [];
    if (icon) return file(path.join(ICONS[set], icon));
    if (REAL[name]) return file(path.join(__dirname, REAL[name]));
    if (name === 'expo-image') return context.resolveRequest(context, name, platform);
    if (/\/link\/link$/.test(name)) return file(mine.get('link'));
    return resolveRequest(context, name, platform);
  };
  return config;
}

module.exports = leafFor(__dirname);
module.exports.leafFor = leafFor;
