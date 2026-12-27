#!/bin/bash
# Moves what `tauri build` made into one folder, under the names a release has.
#   tools/release/collect.sh <LeafDesk | "Leaf Installer"> <folder>
# Do it for one app before building the other: Tauri clears the AppImage folder each time.
set -euo pipefail
app=$1; mkdir -p "$2"; out=$(realpath "$2"); name=${app// /-}
cd "$(dirname "$0")/../../desktop/target/release/bundle"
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
else
  take "$name-Linux.AppImage" appimage/"$app"_*.AppImage
  take "$name-Linux.deb" deb/"$app"_*.deb
  take "$name-Linux.rpm" rpm/"$app"-*.rpm
fi
ls -la "$out"
