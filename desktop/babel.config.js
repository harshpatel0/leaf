const fs = require('fs');
const path = require('path');

/** Lucide has 1,700 icons, Phosphor 1,500, and Leaf uses a few of them. Each is imported from its own file, so the rest stay out of the page.
 * For LeafDesk, and for the website's phone (site/leaf).
 * `one-icon/…` is found by metro.config.js: a full path here would be kept in Metro's cache, which other checkouts share. */
const PHOSPHOR = path.join(__dirname, '../node_modules/phosphor-react-native/lib/module/icons');
const FROM = path.join(__dirname, '../node_modules/lucide-react-native/dist/esm');
const files = new Map();
for (const [, names, file] of fs.readFileSync(path.join(FROM, 'lucide-react-native.mjs'), 'utf8').matchAll(/export \{([^}]*)\} from '([^']+)'/g)) {
  for (const [, name] of names.matchAll(/default as (\w+)/g)) files.set(name, file.replace('./', ''));
}
const oneIconEach = ({ types: t }) => ({
  visitor: {
    ImportDeclaration(at) {
      const { source, specifiers, importKind } = at.node;
      if (!/^(lucide|phosphor)-react-native$/.test(source.value) || importKind === 'type') return;
      const phosphor = source.value === 'phosphor-react-native';
      const from = (name) => `one-icon/${phosphor ? `phosphor/${name}.js` : `lucide/${files.get(name)}`}`;
      const plain = (one) => t.isImportSpecifier(one) && one.importKind !== 'type' && (phosphor ? fs.existsSync(path.join(PHOSPHOR, `${one.imported.name}.js`)) : files.has(one.imported.name));
      const own = specifiers.filter(plain).map((one) => t.importDeclaration([phosphor ? t.importSpecifier(one.local, one.imported) : t.importDefaultSpecifier(one.local)], t.stringLiteral(from(one.imported.name))));
      const rest = specifiers.filter((one) => !plain(one));
      // Anything else is a type.
      if (rest.length) own.push(Object.assign(t.importDeclaration(rest, source), { importKind: 'type' }));
      at.replaceWithMultiple(own);
    },
  },
});

module.exports = function (api) {
  api.cache(true);
  return { presets: ['babel-preset-expo'], plugins: [oneIconEach, 'react-native-worklets/plugin'] };
};
