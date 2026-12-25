#!/usr/bin/env bash
# Builds the example app with the Android SDK's own tools, in a few seconds and without Gradle.
#   ANDROID_HOME=… JAVA_HOME=… tools/app-cards/build.sh [folder for the APK, default builds/app-cards]
# Its key is made the first time and kept in that folder: a new key counts as a different maker, and Leaf asks for trust again.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=${1:-$here/../../builds/app-cards}
tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
platform=$(ls -d "$ANDROID_HOME"/platforms/* | sort -V | tail -1)/android.jar
export PATH="$JAVA_HOME/bin:$PATH"
mkdir -p "$out"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
"$tools/aapt2" link -o "$work/app.apk" --manifest "$here/AndroidManifest.xml" -I "$platform"
find "$here/src" -name '*.java' -print0 | xargs -0 javac -Xlint:-options -source 17 -target 17 -classpath "$platform" -d "$work/classes"
find "$work/classes" -name '*.class' -print0 | xargs -0 "$tools/d8" --release --min-api 24 --lib "$platform" --output "$work"
(cd "$work" && jar uf app.apk classes.dex)
"$tools/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"
key=$out/example.jks
[ -f "$key" ] || keytool -genkeypair -keystore "$key" -storepass example -keypass example -alias example -dname 'CN=Leaf card example' -keyalg RSA -keysize 2048 -validity 10000
"$tools/apksigner" sign --ks "$key" --ks-pass pass:example --out "$out/card-example.apk" "$work/aligned.apk"
rm -f "$out/card-example.apk.idsig"
echo "$out/card-example.apk"
