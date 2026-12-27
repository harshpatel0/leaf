# Leaf Installer for Android

Puts Leaf on a phone without a computer. Most phones block Leaf as a download, because of the permissions it asks for, but take it as an update to an app that's there already. So this has Leaf's own package name and key, and asks for nothing but the internet and installing apps. It downloads the newest Leaf from GitHub and hands it to Android, which asks you. Leaf then takes its place, so nothing's left to remove.

Android only accepts an update signed with the same key as what's there, so it can't be made to install anything but Leaf.

One Java file and no libraries. `make.sh` builds it in a few seconds without Gradle, and says what it needs. The release workflow runs it.

To try it on an emulator, `LEAF_NEWEST=http://127.0.0.1:<port>/leaf.json` builds one that looks there instead, on any kind of processor. Sign it with the same key as the Leaf it's given.
