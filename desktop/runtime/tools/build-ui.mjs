/**
 * The window (../ui) and the phone in it (../phone), both into ../dist. The phone is the website's, so it's put together as
 * site/build.ts does: a page of its own, with the pictures and fonts beside it.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(HERE, '../..');
const DIST = join(HERE, 'dist');

function make(folder, to) {
  const { status } = spawnSync(process.execPath, [join(ROOT, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web', '--output-dir', to], { cwd: folder, stdio: 'inherit', env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' } });
  if (status !== 0) process.exit(status ?? 1);
}
const bring = (from, to) => cpSync(join(ROOT, from), join(DIST, to), { recursive: true });

// What the website's Leaf reads from files that are made for it.
for (const script of ['site/leaf/icons.js', 'site/leaf/phrases.js']) {
  const { status } = spawnSync(process.execPath, [join(ROOT, script)], { cwd: ROOT, stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
}
rmSync(DIST, { recursive: true, force: true });
make(HERE, DIST);
const phone = join(HERE, 'phone/dist');
make(join(HERE, 'phone'), phone);

const scripts = join(phone, '_expo/static/js/web');
const [script, ...others] = readdirSync(scripts).filter((name) => name.endsWith('.js'));
if (!script || others.length > 0) throw new Error('Expected one script from Expo');
mkdirSync(join(DIST, 'phone'), { recursive: true });
cpSync(join(scripts, script), join(DIST, 'phone', script));
writeFileSync(join(DIST, 'phone/index.html'), readFileSync(join(ROOT, 'site/pages/phone.html'), 'utf8').replace('{{script}}', script));
// The pictures its code asks for, which it names from the top.
cpSync(join(phone, 'assets'), join(DIST, 'assets'), { recursive: true });

bring('assets/showcase/wall.jpg', 'media/wall.jpg');
for (const name of ['diani-sunrise', 'diani', 'diani-afternoon', 'mombasa']) bring(`assets/backgrounds/${name}.jpg`, `media/${name}.jpg`);
for (const weight of ['400Regular', '500Medium', '600SemiBold', '700Bold', '800ExtraBold']) bring(`node_modules/@expo-google-fonts/jost/${weight}/Jost_${weight}.ttf`, `fonts/jost-${weight.slice(0, 3)}.ttf`);
bring('node_modules/@expo-google-fonts/jost/LICENSE_FONT', 'fonts/LICENCE.txt');
