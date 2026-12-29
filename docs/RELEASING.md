# Making a release

Leaf and LeafDesk are in one repo, usually with releases of their own. Release only the one that changed. When the two go together, one Leaf release has both. GitHub Actions builds it (`.github/workflows/release.yml`) and leaves a draft. Nobody gets it until a person publishes that.

| Tag | Makes |
|---|---|
| `v2.0.1` | Leaf 2.0.1, and Leaf Installer and Leaf Runtime, which have Leaf's version |
| `leafdesk-v0.3.2` | LeafDesk 0.3.2 |

2.0.0 and 2.1.0 have LeafDesk in them. To do that again, add the tag and LeafDesk's version to `TOGETHER` in `tools/release/release.ts`, and tag only `v…`.

**If you change what the two say to each other, release both,** LeafDesk first. Until people have both, one side is older.

## Steps

1. **Raise its version.**
   - Leaf: `app.json` and `package.json`.
   - LeafDesk: `desktop/package.json`, `desktop/src-tauri/tauri.conf.json`, `desktop/src-tauri/Cargo.toml` and `desktop/Cargo.lock`.
2. **Say what's new**, in `src/consts/changelog.ts` or `desktop/ui/changelog.ts`. The release's notes are made from it, with a link to the other app that goes with it. That's whichever version is in the repo, so don't raise the other's until you're releasing it.
3. **Check it:** `bun tools/release/run.ts check v2.0.1`, and `bun tools/release/run.ts notes v2.0.1` to read the notes.
4. **Rehearse**, if the workflow, a dependency or anything native changed: Actions → Release → Run workflow. It builds one or both with a debug key and no secrets, and publishes nothing. The files are on the run's page for five days. Don't put that APK on a phone with a real Leaf: Android won't allow it.
5. **Tag it on `master`**, and push the tag:

   ```bash
   git tag v2.0.1
   git push origin v2.0.1
   ```

6. **Approve it.** The jobs that use the keys start together, and wait for one yes on the run's page.
7. **Try the draft's files** on a phone or a computer, over the version before. Then publish it.
8. **Approve it once more**, under Actions → Published. That's for the Linux repos.

If a build fails before anything's published, delete the draft and the tag, fix it and tag again. Once it's published, don't replace its files: make a new version.

## Desktop apps that haven't changed

Before building, the workflow makes one number for each desktop app from what goes into it: its window as built, its Rust and ours that it uses, the crates from others, and how it's built (`tools/release/reuse.ts`). It's kept in the app's update file as `inputs`. When the latest release has the same number, the app isn't built again: its files are copied, checked, and put on the new release.

A copied app keeps its old version number, in the app and in its update file, so nobody is offered what they already have. Any change to `release.yml` builds them all, and so does a rehearsal.

## What's in a release

These names never change. The apps and the website count on it.

| On a Leaf release | |
|---|---|
| `Leaf.apk` | For 64-bit ARM phones |
| `Leaf-Installer-Android.apk` | Goes on first, then Leaf over it ([why](../tools/android-installer/README.md)) |
| `Leaf-Installer-Windows.exe`, `Leaf-Installer-Linux.AppImage`, `.deb` and `.rpm` | Like the Android one, they download `Leaf.apk` from the latest release |
| `Leaf-Installer-Mac.dmg` and `.app.tar.gz` | The `.app.tar.gz` is what it updates from |
| `Leaf-Runtime-Windows.exe`, `-Linux.AppImage`, `.deb`, `.rpm`, `-Mac.dmg` and `.app.tar.gz` | [Leaf Runtime](LEAF_RUNTIME.md) |
| `leaf.json`, `leaf-installer.json`, `leaf-runtime.json`, `leafdesk.json` | What each app reads to find an update |
| `Linux-Repos.tar` | The apt and dnf repos, which the website unpacks |

| On a LeafDesk release, or a Leaf one with both | |
|---|---|
| `LeafDesk-Windows.exe`, `LeafDesk-Linux.AppImage`, `.deb` and `.rpm` | |
| `LeafDesk-Mac.dmg` and `.app.tar.gz` | |
| `leafdesk.json` | |

Each release has `SHA256SUMS.txt` and `LICENCES.txt`.

### Once it's published

GitHub has one "latest" release for the whole repo, and every app looks there. So **the latest is always a Leaf**, and `releases/latest/download/<name>` works for what's on a Leaf release. `published.yml` sees to the rest:

- If GitHub made a LeafDesk the latest, it's put back. You can untick "Set as the latest release" when you publish one, but it doesn't matter.
- `leafdesk.json` on the latest Leaf is swapped for the newest LeafDesk's, which leads to LeafDesk's own release. That's the only file that changes on a release that's out, along with `Linux-Repos.tar`.
- The website is made again, with links to both.
- The Linux repos are made again from the newest of each, after your yes.

A pre-release is left out of all this, so nobody is offered it.

## Macs

Each app is built once for both processors. They're signed ad hoc, not with an Apple Developer ID, and aren't notarised, so a Mac stops one the first time until it's allowed under System Settings → Privacy & Security → Open Anyway. LeafDesk also asks for its keychain again after an update. [MAC.md](MAC.md) has how to build and open them. **None has been run on a Mac yet.** Try the draft's files on one before publishing.

## How each one updates

Leaf and LeafDesk look once a day while they're open, and can be told not to. Leaf Installer and Leaf Runtime look when they open. None of them installs anything without being asked.

| | |
|---|---|
| **Leaf, Android 12 and up** | Says so in At a Glance and nowhere else. Once you tap Update it downloads, then goes in while you're in another app, without Android asking. The first time, you have to let Leaf install apps in Android's settings. If Android still wants to ask, At a Glance says to finish it |
| **Leaf, before Android 12** | The same, but you tap Finish and Android asks |
| **LeafDesk and Leaf Installer, Windows** | Downloads the installer, checks its signature, runs it and opens again |
| **Any of them, Mac** | Replaces itself, after the same check |
| **Both, AppImage** | Replaces itself, after the same check |
| **Both, .deb** | Installs the new .deb after the same check. Linux asks for your password |
| **Both, .rpm** | The same, if Leaf's repo was added. Fedora refuses a package whose key it doesn't know, so otherwise it opens the website |
| **Both, anything else** | Says there's a newer one and opens the website |
| **From the apt or dnf repo** | With the rest of the system too |

Android only takes a Leaf signed with the same key, and a phone too old for it isn't offered it. On computers each kind is only offered its own kind of file: `leafdesk.json`, `leaf-installer.json` and `leaf-runtime.json` have an entry for each. The code for both is `desktop/updates`.

Leaf's Android version code comes from its version (2.0.1 is 20001, from `plugins/withVersionCode.js`), so it has to go up for Android to take it. Minor and patch numbers stop at 99.

## The Linux repos

`tools/release/repos.sh` makes an apt and a dnf repo out of the release's packages, and signs them. They go on the website at `/apt` and `/rpm`. Only the latest version is in them. The packages are `leaf-desk`, `leaf-installer` and `leaf-runtime`.

The key's public half is `site/leaf-packages.asc`. Changing it means everyone has to add the repo again.

## Setting it up

Once, in the repo's settings:

1. **Environments → `release`:** a required reviewer, and only tags matching `v*` and `leafdesk-v*`.
2. **Its secrets**, which only that environment has:

   | Secret | |
   |---|---|
   | `LEAF_KEYSTORE_BASE64` | The keystore: `base64 -w0 <file>` |
   | `LEAF_KEYSTORE_PASSWORD` | |
   | `LEAF_KEY_ALIAS` | |
   | `LEAF_KEY_PASSWORD` | Only if it isn't the same as the keystore's |
   | `LEAFDESK_UPDATER_KEY` | What's in LeafDesk's private updater key |
   | `LEAF_PACKAGES_KEY` | The private half of `site/leaf-packages.asc` |

3. **Pages → Source:** GitHub Actions. Then **Environments → `github-pages`:** allow both kinds of tag as well as `master`, or a release can't update the website.
4. **Rules** for `master` and for both kinds of tag, so only maintainers can make or move them.

**Keep all three keys backed up somewhere else.** GitHub won't show a secret again. Without them:

| Lost | |
|---|---|
| The keystore | Nobody can update Leaf without uninstalling it |
| The updater key | No LeafDesk or Leaf Installer can update itself, and Leaf Installer turns down every new Leaf |
| The packages key | Everyone on apt or dnf has to add the repo again |

The checksum in `release.yml` (`SIGNER`) is of Leaf's public certificate. A real release fails if the APK isn't signed with that key.
