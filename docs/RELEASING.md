# Making a release

One tag makes everything: Leaf, LeafDesk and Leaf Installer, always from the same commit, as both ends of the connection have to match. GitHub Actions builds it (`.github/workflows/release.yml`) and leaves a draft. Nobody gets it until a person publishes that.

## Steps

1. **Raise the versions.**
   - Leaf: `app.json` and `package.json`. It goes up every time, even if only LeafDesk changed, as the tag is Leaf's version.
   - LeafDesk, if it changed: `desktop/package.json`, `desktop/src-tauri/tauri.conf.json`, `desktop/src-tauri/Cargo.toml` and `desktop/Cargo.lock`.
2. **Say what's new**, in `src/consts/changelog.ts` and `desktop/ui/changelog.ts`. The release's notes are made from both.
3. **Check it:** `bun tools/release/run.ts check v2.0.1`, and `bun tools/release/run.ts notes` to read the notes.
4. **Rehearse**, if the workflow, a dependency or anything native changed: Actions → Release → Run workflow. It builds everything with a debug key and no secrets, and publishes nothing. The files are on the run's page for five days. Don't put that APK on a phone with a real Leaf: Android won't allow it.
5. **Tag it on `master`**, and push the tag:

   ```bash
   git tag v2.0.1
   git push origin v2.0.1
   ```

6. **Approve it.** Jobs that use the keys wait for a yes on the run's page.
7. **Try the draft's files** on a phone and a computer, over the version before. Then publish it as the latest release. Leaf and LeafDesk notice within a day.

If a build fails before anything's published, delete the draft and the tag, fix it and tag again. Once it's published, don't replace its files: make a new version.

## What's in a release

These names never change, so `releases/latest/download/<name>` always works. The apps and the website count on it.

| File | |
|---|---|
| `Leaf.apk` | For 64-bit ARM phones |
| `Leaf-Installer-Android.apk` | Goes on first, then Leaf over it ([why](../tools/android-installer/README.md)) |
| `LeafDesk-Windows.exe`, `LeafDesk-Linux.AppImage`, `.deb` and `.rpm` | |
| `Leaf-Installer-Windows.exe`, `Leaf-Installer-Linux.AppImage`, `.deb` and `.rpm` | Like the Android one, they download `Leaf.apk` from the latest release |
| `Linux-Repos.tar` | The apt and dnf repos, which the website unpacks |
| `leaf.json`, `leafdesk.json`, `leaf-installer.json` | What each app reads to find an update |
| `SHA256SUMS.txt`, `LICENCES.txt` | |

A release marked as a pre-release isn't "latest", so nobody is offered it.

## How each one updates

Leaf and LeafDesk look once a day while they're open, and can be told not to. Leaf Installer looks when it opens. None of them installs anything without being asked.

| | |
|---|---|
| **Leaf, Android 12 and up** | Says so in At a Glance and nowhere else. Once you tap Update it downloads, then goes in while you're in another app, without Android asking. The first time, you have to let Leaf install apps in Android's settings. If Android still wants to ask, At a Glance says to finish it |
| **Leaf, before Android 12** | The same, but you tap Finish and Android asks |
| **LeafDesk and Leaf Installer, Windows** | Downloads the installer, checks its signature, runs it and opens again |
| **Both, AppImage** | Replaces itself, after the same check |
| **Both, .deb** | Installs the new .deb after the same check. Linux asks for your password |
| **Both, .rpm** | The same, if Leaf's repo was added. Fedora refuses a package whose key it doesn't know, so otherwise it opens the website |
| **Both, anything else** | Says there's a newer one and opens the website |
| **From the apt or dnf repo** | With the rest of the system too |

Android only takes a Leaf signed with the same key, and a phone too old for it isn't offered it. On computers each kind is only offered its own kind of file: `leafdesk.json` and `leaf-installer.json` have an entry for each. The code for both is `desktop/updates`.

Leaf's Android version code comes from its version (2.0.1 is 20001, from `plugins/withVersionCode.js`), so it has to go up for Android to take it. Minor and patch numbers stop at 99.

## The Linux repos

`tools/release/repos.sh` makes an apt and a dnf repo out of the release's packages, and signs them. They go on the website at `/apt` and `/rpm`, so publishing a release runs **Website** again. Only the latest version is in them. The packages are `leaf-desk` and `leaf-installer`.

The key's public half is `site/leaf-packages.asc`. Changing it means everyone has to add the repo again.

## Setting it up

Once, in the repo's settings:

1. **Environments → `release`:** a required reviewer, and only tags matching `v*`.
2. **Its secrets**, which only that environment has:

   | Secret | |
   |---|---|
   | `LEAF_KEYSTORE_BASE64` | The keystore: `base64 -w0 <file>` |
   | `LEAF_KEYSTORE_PASSWORD` | |
   | `LEAF_KEY_ALIAS` | |
   | `LEAF_KEY_PASSWORD` | Only if it isn't the same as the keystore's |
   | `LEAFDESK_UPDATER_KEY` | What's in LeafDesk's private updater key |
   | `LEAF_PACKAGES_KEY` | The private half of `site/leaf-packages.asc` |

3. **Pages → Source:** GitHub Actions. Then **Environments → `github-pages`:** allow `v*` tags as well as `master`, or a release can't update the website.
4. **Rules** for `master` and for `v*` tags, so only maintainers can make or move them.

**Keep all three keys backed up somewhere else.** GitHub won't show a secret again. Without them:

| Lost | |
|---|---|
| The keystore | Nobody can update Leaf without uninstalling it |
| The updater key | No LeafDesk or Leaf Installer can update itself, and Leaf Installer turns down every new Leaf |
| The packages key | Everyone on apt or dnf has to add the repo again |

The checksum in `release.yml` (`SIGNER`) is of Leaf's public certificate. A real release fails if the APK isn't signed with that key.
