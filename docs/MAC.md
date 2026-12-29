# Mac builds

LeafDesk, Leaf Installer and Leaf Runtime build for Mac. One app runs on Apple silicon and Intel.

**None has been run on a Mac yet**, and the commands here for your own Mac are the release workflow's, not yet tried by hand.

## Building on a Mac

You need:

- Xcode's command line tools: `xcode-select --install`
- [Rust](https://rustup.rs) 1.92 or newer, with both processors: `rustup target add aarch64-apple-darwin x86_64-apple-darwin`
- [Bun](https://bun.sh) and Node 22

From the repo's root:

```sh
bun install --frozen-lockfile
cd desktop             # LeafDesk. Or desktop/installer, or desktop/runtime
bunx tauri build --bundles app,dmg --target universal-apple-darwin
```

The `.app` and `.dmg` land in `desktop/target/universal-apple-darwin/release/bundle/`, for all three.

For only your own Mac's processor, which is quicker, leave out `--target`. They're then in `desktop/target/release/bundle/`.

To run one while working on it, `bun run app` in the same folder.

LeafDesk and Leaf Installer get `adb` and scrcpy's server as they build (`desktop/tools/get-adb.mjs`), so the first build needs the internet. scrcpy's two Mac downloads have the same `adb`, which already has both processors in it.

A build of your own needs no signing key, and doesn't make update files. It does look for Leaf's updates: see [updates.ts](../updates.ts).

## Building without a Mac

A practice release builds everything on GitHub, and publishes nothing:

```sh
gh workflow run release.yml --ref <branch>
gh run download <run> -n leafdesk-Mac          # or leaf-installer-Mac, leaf-runtime-Mac
```

The files are kept for 5 days. [RELEASING.md](RELEASING.md) has the real releases.

The workflow uses the `macos-15-intel` runner, as jobs on `macos-15` were often never given a machine. The runner's processor doesn't change what's built.

## Opening one

They're signed ad hoc, not with an Apple Developer ID, and aren't notarised. macOS stops one the first time: allow it under **System Settings → Privacy & Security → Open Anyway**. If it says the app is damaged:

```sh
xattr -cr "/Applications/Leaf Runtime.app"
```

## To try on a Mac

| App | Check |
|---|---|
| **Leaf Runtime** | Opens a card pack, and the card changes when the file does |
| **Leaf Installer** | Finds a phone by cable and over WiFi, and installs Leaf |
| **LeafDesk** | Asks for local network access, connects to the phone, shows its screen, and Bluetooth |
| **All** | The window's buttons and size, and an update from one release to the next |

## Where the Mac parts are

| | |
|---|---|
| `tauri.macos.conf.json` in each app | The window and the ad hoc signature |
| `Info.plist` in `desktop/src-tauri`, `installer/src-tauri`, `runtime/src-tauri` | What macOS asks permission for |
| `.github/workflows/release.yml` | The Mac builds |
| `tools/release/collect.sh` | Names a release's files. For the workflow: it expects its folders |
