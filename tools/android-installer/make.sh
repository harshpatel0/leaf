#!/bin/bash
# Makes Leaf Installer for Android, signed with Leaf's key: Android only takes Leaf as an update to it if they match.
#   tools/android-installer/make.sh <out.apk>
# Needs a JDK, ANDROID_HOME, LEAF_KEYSTORE, LEAF_KEYSTORE_PASSWORD and LEAF_KEY_ALIAS (and LEAF_KEY_PASSWORD if it differs).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=$(realpath -m "$1"); keystore=$(realpath "$LEAF_KEYSTORE")
newest() { ls -d "$ANDROID_HOME/$1"/* | sort -V | tail -1; }
tools=$(newest build-tools); android="$(newest platforms)/android.jar"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cp -r "$here"/{AndroidManifest.xml,res,src} "$work"
cd "$work"; mkdir classes assets dex
cp "$here"/../../assets/fonts/GlacialIndifference-{Regular,Bold}.ttf assets/
if [ -n "${LEAF_NEWEST:-}" ]; then
  sed -i "s|https://[^<]*/leaf.json|$LEAF_NEWEST|; s|name=\"test\">false|name=\"test\">true|" res/values/values.xml
  sed -i 's|<application |<application android:usesCleartextTraffic="true" |' AndroidManifest.xml
fi

"$tools/aapt2" compile --dir res -o res.zip
# The version is lower than any Leaf's. Leaf Installer on a computer knows "installer" isn't Leaf (desktop/mirror/src/install.rs).
"$tools/aapt2" link -o app.apk --manifest AndroidManifest.xml -I "$android" -A assets --java src --custom-package com.harshpatel.leaf.installer \
  --min-sdk-version 24 --target-sdk-version 36 --version-code 1 --version-name installer res.zip
javac -nowarn -Xlint:-options -source 11 -target 11 -classpath "$android" -d classes $(find src -name '*.java')
"$tools/d8" --release --min-api 24 --lib "$android" --output dex $(find classes -name '*.class')
(cd dex && jar uf ../app.apk classes.dex)
"$tools/zipalign" -f 4 app.apk aligned.apk
export LEAF_KEYSTORE_PASSWORD LEAF_KEY_PASSWORD="${LEAF_KEY_PASSWORD:-$LEAF_KEYSTORE_PASSWORD}"
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias "$LEAF_KEY_ALIAS" --ks-pass env:LEAF_KEYSTORE_PASSWORD --key-pass env:LEAF_KEY_PASSWORD \
  --v4-signing-enabled false --out "$out" aligned.apk
