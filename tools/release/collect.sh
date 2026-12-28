#!/bin/bash
# Moves what `tauri build` made into one folder, under the names a release has.
#   tools/release/collect.sh <LeafDesk | "Leaf Installer" | "Leaf Runtime"> <folder>
# A Mac's is the one built for both processors (--target universal-apple-darwin).
# If you build both in one place, do it after each: Tauri clears the AppImage folder every time.
set -euo pipefail
app=$1; mkdir -p "$2"; out=$(realpath "$2"); name=${app// /-}
target=release
if [ "${RUNNER_OS:-}" = macOS ]; then target=universal-apple-darwin/release; fi
cd "$(dirname "$0")/../../desktop/target/$target/bundle"
shopt -s nullglob

# There has to be exactly one of each. With a signature, if it's a real release.
take() {
  local to=$1; shift
  [ $# = 1 ] && [ -f "$1" ] || { echo "::error::Expected one file for $to, not $#"; ls -- *; exit 1; }
  mv "$1" "$out/$to"
  if [ -f "$1.sig" ]; then mv "$1.sig" "$out/$to.sig"; fi
}
if [ "${RUNNER_OS:-}" = Windows ]; then
  take "$name-Windows.exe" nsis/"$app"_*-setup.exe
elif [ "${RUNNER_OS:-}" = macOS ]; then
  take "$name-Mac.dmg" dmg/"$app"_*.dmg
  # Only a real release makes what updates are taken from.
  if [ -f "macos/$app.app.tar.gz" ]; then take "$name-Mac.app.tar.gz" "macos/$app.app.tar.gz"; fi
else
  take "$name-Linux.AppImage" appimage/"$app"_*.AppImage
  take "$name-Linux.deb" deb/"$app"_*.deb
  take "$name-Linux.rpm" rpm/"$app"-*.rpm
fi
ls -la "$out"
