# Leaf

A calm home screen for Android, with your apps, cards and messages in one place. It comes with LeafDesk, which puts the same things on your computer.

<p>
  <img src="assets/showcase/tiles.jpg" width="32%" alt="Tiles: drawers of apps over a wallpaper">
  <img src="assets/showcase/root.jpg" width="32%" alt="Root: cards for the weather, a shopping list and a delivery">
  <img src="assets/showcase/glance.jpg" width="32%" alt="At a Glance: a code to copy on the home screen">
</p>

<img src="assets/showcase/desk.jpg" alt="LeafDesk on a computer: notifications, cards, photos and files from the phone">

The phone, messages and photos in these pictures are made up.

## Getting it

**[Download Leaf and LeafDesk](https://harshpatel0.github.io/leaf/download/).** Most phones block Leaf as a download, because of the permissions it asks for. Leaf Installer gets around that, on the phone itself or from a computer. It's nothing special: it gets Leaf from GitHub and installs it. If you'd rather not use it, take the APK and use [Shizuku or adb](https://harshpatel0.github.io/leaf/download/by-hand/).

Leaf and LeafDesk tell you when there's a newer version, and can install it. What changed is in [the releases](https://github.com/harshpatel0/leaf/releases).

[What Leaf keeps, and what it asks for](docs/PRIVACY.md).

## What's here

| | |
|---|---|
| **Leaf** | The launcher: drawers and pinned apps (Tiles), cards (Root), every app (Drawer), At a Glance, Digital Wellbeing, and Leaf Assistant, which runs on your phone |
| **LeafDesk** (`desktop/`) | Leaf on Windows or Linux: cards, notifications, photos, files, the clipboard and your phone's screen |
| **Leaf Installer** (`tools/android-installer/`, `desktop/installer/`) | Puts Leaf on a phone, from the phone or from a computer |
| **Leaf Runtime** (`desktop/runtime/`) | [Tries your cards](docs/LEAF_RUNTIME.md) on a computer |
| **Card kits** (`tools/card-kits/`) | Make your own cards from a server or an Android app. Start with [the guide](docs/MAKING_CARDS.md) |

They're in one repo because they share their code: LeafDesk draws Leaf's own cards, and both ends of the connection have to match.

## Good to know

- Leaf asks for a lot of permissions, such as notification access and all files. Each is for a feature you can leave off.
- Cards ask outside services for things like the weather and share prices. Some of those aren't official and may stop working. Some need a key of your own, in Settings → Connections.
- What Leaf and LeafDesk send each other is encrypted with the Noise protocol, but **nobody independent has reviewed it**.
- LeafDesk is new. It's mostly used on Windows, less on Linux, and its Mac build has never been run.
- The TransTrack card shows trains and buses from a separate app that isn't public yet. Without it, the card has nothing to show.

## Building Leaf

You need [Bun](https://bun.sh), Node 20 or newer, JDK 17, and the Android SDK with platform 36, build tools 36.0.0, NDK 27.1.12297006 and CMake 3.22.1. Expo Go won't work, as Leaf has native code of its own.

```bash
bun install
bunx expo prebuild -p android
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The APK is in `android/app/build/outputs/apk/release/`. It's signed with a debug key, so it can't be installed over a Leaf signed with another one.

For LeafDesk, install Rust and [what Tauri needs](https://tauri.app/start/prerequisites/), then:

```bash
cd desktop
bun run ui           # in a browser, with a made-up phone
bun run app          # the real app
bun run build:app    # an installer
```

[LEAF_INSTALLER.md](docs/LEAF_INSTALLER.md) covers Leaf Installer.

## Updates in your own build

Set `LEAF_UPDATES` to `false` in [updates.ts](updates.ts) before you build, or your Leaf, LeafDesk, Leaf Installer and Leaf Runtime will look for releases from here, and LeafDesk may put one over yours. To update from releases of your own, set `LEAF_UPDATE_URL` there instead.

## Finding your way around

[docs/README.md](docs/README.md) lists the docs, and `CLAUDE.md` describes how the code is laid out. Leaf was written with a lot of help from Claude, and that file is for it, but it's useful to people too. [CONTRIBUTING.md](CONTRIBUTING.md) is for making changes, and [RELEASING.md](docs/RELEASING.md) for putting them out.

## Licence

Leaf, LeafDesk, Leaf Installer and Leaf Runtime are open source, under [version 3 of the GPL](LICENSE). Use them, change them and share them. If you share your own version, its source has to come with it, under the same licence.

[A few terms are added](ADDITIONAL_TERMS.md): keep the credit, and give a changed version its own name and icon.

The licence lets you sell copies. Please don't, unless you've made something of your own out of it. Though I can't really control what you do.

The card kits and example cards are under the [MIT licence](tools/card-kits/LICENSE), so your cards are yours to do anything with. Photos, fonts, icons and a few other things have licences of their own, listed in [THIRD_PARTY.md](THIRD_PARTY.md).
