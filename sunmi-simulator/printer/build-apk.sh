#!/usr/bin/env bash
set -euo pipefail

SDK="${ANDROID_SDK_ROOT:-/opt/android-sdk}"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
OUT="/build/out"
WORK="/build/work"
mkdir -p "$OUT/classes" "$WORK/aar"

curl -fsSL https://repo.maven.apache.org/maven2/com/sunmi/printerlibrary/1.0.24/printerlibrary-1.0.24.aar -o "$WORK/printerlibrary.aar"
unzip -q "$WORK/printerlibrary.aar" classes.jar -d "$WORK/aar"

javac -source 8 -target 8 -Xlint:none \
  -classpath "$PLATFORM:$WORK/aar/classes.jar" \
  -d "$OUT/classes" \
  printer/src/woyou/aidlservice/jiuiv5/VirtualPrinterService.java

"$BT/aapt" package -f \
  -M printer/AndroidManifest.xml \
  -I "$PLATFORM" \
  --min-sdk-version 24 \
  --target-sdk-version 30 \
  -F "$OUT/resources.ap_"

mkdir -p "$OUT/dex"
jar cf "$WORK/virtual-printer-classes.jar" -C "$OUT/classes" .
java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 \
  --release --min-api 24 --lib "$PLATFORM" \
  --output "$OUT/dex" \
  "$WORK/virtual-printer-classes.jar" "$WORK/aar/classes.jar"

cp "$OUT/resources.ap_" "$OUT/unsigned.apk"
(cd "$OUT/dex" && "$BT/aapt" add "$OUT/unsigned.apk" classes.dex >/dev/null)
"$BT/zipalign" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
keytool -genkeypair -keystore "$OUT/debug.keystore" -storepass android -keypass android \
  -alias androiddebugkey -dname "CN=Android Debug,O=Android,C=US" \
  -keyalg RSA -keysize 2048 -validity 10000 >/dev/null 2>&1
"$BT/apksigner" sign --ks "$OUT/debug.keystore" --ks-pass pass:android \
  --key-pass pass:android --out "$OUT/sunmi-virtual-printer.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify "$OUT/sunmi-virtual-printer.apk"
