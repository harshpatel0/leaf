// Puts the Leaf to install in src-tauri/leaf, which tauri.conf.json bundles, and notes its version. LEAF_APK says where it is: a finished
// one, signed with Leaf's own key, for the phones it's meant for. It needs the Android SDK's build tools (ANDROID_HOME), and Java.

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const PACKAGE = 'com.harshpatel.leaf';
const { LEAF_APK: apk, ANDROID_HOME: sdk, LEAF_APK_FOR_TESTS: testing } = process.env;
if (!apk) throw new Error('Set LEAF_APK to the Leaf APK that this installer is for');
if (!sdk) throw new Error('Set ANDROID_HOME, to check the APK');

const tools = path.join(sdk, 'build-tools');
const newest = readdirSync(tools).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
const windows = process.platform === 'win32';
const tool = (name, end, args) => execFileSync(path.join(tools, newest, windows ? name + end : name), args, { encoding: 'utf8', maxBuffer: 1 << 26, shell: windows && end === '.bat' });

const about = tool('aapt2', '.exe', ['dump', 'badging', apk]);
const [, name, version] = /^package: name='([^']+)'.* versionName='([^']+)'/m.exec(about) ?? [];
if (name !== PACKAGE) throw new Error(`${apk} is ${name ?? 'not an app'}, not Leaf`);

// Android only lets the same key update an app, so a phone given one of these could never have a real Leaf over it.
const signer = tool('apksigner', '.bat', ['verify', '--print-certs', apk]);
if (/CN=Android Debug/.test(signer) && !testing) throw new Error(`${apk} is signed with a debug key`);

const to = path.join(import.meta.dirname, 'src-tauri', 'leaf');
mkdirSync(to, { recursive: true });
copyFileSync(apk, path.join(to, 'leaf.apk'));
writeFileSync(path.join(to, 'leaf.json'), JSON.stringify({ version }));
console.log(`Leaf ${version}, for ${/^native-code: (.*)$/m.exec(about)?.[1] ?? 'any phone'}`);
