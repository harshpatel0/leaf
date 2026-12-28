// Gets what LeafDesk reaches the phone's screen with: adb, and scrcpy's server, which runs on the phone. Both come in scrcpy's own release,
// and only one that's exactly as expected is used. It's kept in tools/.kept, so it's asked for once. They end up in src-tauri/tools, which
// tauri.conf.json bundles.
//
// A new version: change it here with the hashes from its release's SHA256SUMS.txt, and in mirror/src/screen.rs after checking that nothing
// it relies on has changed (the server's options, its sockets and app/src/control_msg.c).

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const VERSION = '5.2';
const FROM = {
  'windows-x86_64': { name: 'win64', kind: 'zip', sha256: 'f5f70ed1f7fa09577f1b6d79743623bfd52f325c5e4d3c37eec6771d8234e0fa', files: ['adb.exe', 'AdbWinApi.dll', 'AdbWinUsbApi.dll'] },
  'linux-x86_64': { name: 'linux-x86_64', kind: 'tar.gz', sha256: 'b5a13b73dd82d39dd2816b68e28c2f1ef8944d116b29b21b7f0ffd4cda174a9d', files: ['adb'] },
  'macos-aarch64': { name: 'macos-aarch64', kind: 'tar.gz', sha256: 'd17e8898825532316eb8b15fb1cd2a2c23059d621b1d5ff5918469c7b2ecf454', files: ['adb'] },
  'macos-x86_64': { name: 'macos-x86_64', kind: 'tar.gz', sha256: '52abe47b42f851d0514c123fee6973e7973603a4f9fa61edadc77aac710daecc', files: ['adb'] },
};
const SERVER = '24c077cb675b72adfa759e9d46a561585201a999fba172e196de85c71aae7e56';

const here = import.meta.dirname;
const to = path.join(here, '..', 'src-tauri', 'tools');
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

// Tauri says what it's building for. Without it, it's for this computer.
const system = { win32: 'windows', darwin: 'macos', linux: 'linux' }[process.platform];
const platform = { darwin: 'macos' }[process.env.TAURI_ENV_PLATFORM] ?? process.env.TAURI_ENV_PLATFORM ?? system;
const arch = process.env.TAURI_ENV_ARCH ?? { x64: 'x86_64', arm64: 'aarch64' }[process.arch];
// A Mac's app for both processors needs an adb with both in it. 5.2's two Mac downloads carry the very same one, which already has. If a
// later version's differ, they're joined.
const wanted = platform === 'macos' && arch === 'universal' ? ['aarch64', 'x86_64'] : [arch];
if (!FROM[`${platform}-${wanted[0]}`]) {
  console.warn(`scrcpy has no adb for ${platform} on ${arch}, so this LeafDesk won't show the phone's screen.`);
  process.exit();
}

/** One of scrcpy's downloads, checked, and unpacked in a folder that's thrown away after. */
async function unpack(what) {
  const folder = path.join(here, '.kept', `${VERSION}-${what.name}`);
  const archive = `${folder}.${what.kind}`;
  if (!existsSync(archive) || sha256(archive) !== what.sha256) {
    const address = `https://github.com/Genymobile/scrcpy/releases/download/v${VERSION}/scrcpy-${what.name}-v${VERSION}.${what.kind}`;
    console.log(`Getting ${address}`);
    const answer = await fetch(address);
    if (!answer.ok) throw new Error(`${address}: ${answer.status}`);
    const bytes = Buffer.from(await answer.arrayBuffer());
    if (createHash('sha256').update(bytes).digest('hex') !== what.sha256) throw new Error(`${address} isn't what it should be`);
    mkdirSync(path.dirname(archive), { recursive: true });
    writeFileSync(archive, bytes);
  }

  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  // Windows' own tar reads zips too. Git's, which a shell may find first, doesn't, and takes D: for another computer.
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
  if (what.kind === 'zip' && process.platform !== 'win32') execFileSync('unzip', ['-q', archive, '-d', folder]);
  else execFileSync(tar, ['-xf', archive, '-C', folder]);
  const inside = path.join(folder, `scrcpy-${what.name}-v${VERSION}`);

  if (sha256(path.join(inside, 'scrcpy-server')) !== SERVER) throw new Error('scrcpy’s server isn’t what it should be');
  return { folder, inside, files: what.files };
}

const got = [];
for (const one of wanted) got.push(await unpack(FROM[`${platform}-${one}`]));
const [{ inside, files }] = got;
for (const old of readdirSync(to)) if (old !== 'NOTICE.txt') rmSync(path.join(to, old));
for (const file of [...files, 'scrcpy-server']) copyFileSync(path.join(inside, file), path.join(to, file));
const adbs = got.map((one) => path.join(one.inside, 'adb'));
if (got.length > 1 && sha256(adbs[0]) !== sha256(adbs[1])) execFileSync('lipo', ['-create', ...adbs, '-output', path.join(to, 'adb')]);
if (files.includes('adb')) chmodSync(path.join(to, 'adb'), 0o755);
for (const { folder } of got) rmSync(folder, { recursive: true });
