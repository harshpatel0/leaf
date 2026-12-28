# Leaf Installer

A small desktop app that downloads the newest Leaf from GitHub and puts it on a phone over adb. Most phones block a downloaded Leaf because of the permissions it asks for, so this is the way to get it from a computer. [Leaf Installer for Android](../tools/android-installer/README.md) does it without one, and is a separate thing. A phone that only has that one counts here as having no Leaf. People can still use adb themselves, or Shizuku.

**It only installs.** It doesn't pair, and LeafDesk doesn't carry Leaf. That keeps the two apart.

## What you see

One window that always shows the next thing to do (`useStep` in `desktop/installer/ui/App.tsx`):

1. **No phone:** how to turn on debugging and plug in, or do it over WiFi.
2. **Waiting:** the phone is asking whether to allow this computer, or isn't answering.
3. **Which phone,** if there are several.
4. **Ready:** Install, Update from an older version, or Open Leaf when it's already there. A newer Leaf is never replaced.
5. **Downloading,** if it hasn't already, and copying. Then the phone installs it, and may ask first.
6. **Done,** with Open Leaf. Or why not, in plain words.

It looks for phones every 1.5 seconds, but not while installing.

## Where things are

| | |
|---|---|
| `desktop/installer/ui/` | The window. `store.ts` is what's going on, `steps.tsx` each step, `host.ts` the Rust side, `sample.ts` a made-up phone for a browser |
| `desktop/installer/src-tauri/src/main.rs` | All its commands |
| `desktop/installer/src-tauri/src/leaf.rs` | Finds the newest Leaf, downloads it and checks it |
| `desktop/mirror/src/install.rs` | Installing, reading which version is there, opening it, and the words for each way it can fail |
| `desktop/ui/parts/LetIn.tsx`, `PairingCodes` in `mirror/src/setup.rs` | Letting a computer in over WiFi debugging, shared with LeafDesk's Phone view |

It's a workspace of its own in both bun and cargo. Shared parts come from `desktop/ui/parts` and Leaf's `src/`. **Don't import `@/ui/Row`, or anything that reaches `@/showcase/DemoStage`**: that brings nearly all of Leaf along, and tripled the size of the page.

## How it installs

- `leaf.json` on the latest release says which Leaf is newest. The APK is kept, so a second phone doesn't download it again.
- The APK has to match the size in `leaf.json` and be signed with LeafDesk's updater key. Android only checks who signed an app when it's an update, so a first install needs this.
- The APK goes down one adb connection to `cmd package install -r -S <size>`, as `adb install` does. `-r` keeps what's in the Leaf that's there.
- **Versions are compared by name** (2.0.0), as Leaf builds from before the releases on GitHub all have the same Android version code. Newer ones work theirs out from the version (`plugins/withVersionCode.js`), so Android won't put an older Leaf over a newer one.
- Android only updates an app signed with the same key.
- If adb is already running it's shared. Otherwise its own is started, and stopped as it closes.
- **It updates itself** like LeafDesk, with the same key and code (`desktop/updates`). It looks as it opens, and only says so in a line at the bottom.
- Its version is Leaf's: `tauri.conf.json` reads `package.json` in the root.

## Working on it

```bash
cd desktop/installer
bun run ui          # in a browser. In its console: samplePhone.plug(), samplePhone.plug({ leaf: { version: '1.9.2' } }), samplePhone.clear(), samplePhone.now.fail = '…'
../../node_modules/.bin/tsc --noEmit -p .
ANDROID_HOME=<sdk> bun run app
cargo run -p leafdesk-mirror --example install -- <adb> com.harshpatel.leaf [<apk>]   # from desktop/: no window
```

Until there's a release, give a debug build one of your own: `LEAF_NEWEST=<address of a leaf.json>`. Only put an APK on a real phone if it's signed with the same key as its Leaf.

## Checked, and not

Checked: every step in a browser; downloading, keeping and refusing a changed or cut-off APK, in tests; the Linux packages on Fedora, Debian and Ubuntu, which install and upgrade; updating itself as an AppImage, .deb and .rpm, from a stand-in for GitHub; an earlier one with Leaf inside, on Linux with an emulator.

Not checked:

- **the real window downloading from a release,** as there isn't one yet
- **Windows, and any real phone**
- WiFi debugging from this window (the same code works in LeafDesk)
- the words for refusals other than a different key. They're from Android's names for them
- **a Mac.** It's built for releases, and has never been run on one

It isn't signed for Windows, so SmartScreen may warn about it.
