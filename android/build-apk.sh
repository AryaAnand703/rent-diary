#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
SDK_DIR="${ANDROID_SDK_ROOT:-$HOME/.local/android-sdk}"
BUILD_TOOLS_VERSION="${BUILD_TOOLS_VERSION:-35.0.0}"
PLATFORM_VERSION="${PLATFORM_VERSION:-android-35}"

BUILD_TOOLS="$SDK_DIR/build-tools/$BUILD_TOOLS_VERSION"
ANDROID_JAR="$SDK_DIR/platforms/$PLATFORM_VERSION/android.jar"

if [[ ! -d "$BUILD_TOOLS" || ! -f "$ANDROID_JAR" ]]; then
  echo "Android SDK build-tools ($BUILD_TOOLS_VERSION) or platform ($PLATFORM_VERSION) not found in $SDK_DIR"
  exit 1
fi

WORK_DIR="$(mktemp -d /tmp/rentdiary-apk.XXXXXX)"
trap 'rm -rf "$WORK_DIR"' EXIT

mkdir -p "$WORK_DIR/assets/www" "$WORK_DIR/res" "$WORK_DIR/gen" "$WORK_DIR/classes" "$WORK_DIR/dex" "$WORK_DIR/compiled"

# 1. Copy web app into assets/www
cp "$ROOT_DIR/index.html" "$ROOT_DIR/styles.css" "$ROOT_DIR/manifest.webmanifest" "$ROOT_DIR/sw.js" "$WORK_DIR/assets/www/"
cp -r "$ROOT_DIR/js" "$ROOT_DIR/icons" "$WORK_DIR/assets/www/"

# 2. Copy Android resources + launcher icon
cp -r "$ANDROID_DIR/res/"* "$WORK_DIR/res/"
mkdir -p "$WORK_DIR/res/mipmap-xxxhdpi" "$WORK_DIR/res/mipmap-xxhdpi" "$WORK_DIR/res/mipmap-xhdpi"
cp "$ROOT_DIR/icons/icon-512.png" "$WORK_DIR/res/mipmap-xxxhdpi/ic_launcher.png"
cp "$ROOT_DIR/icons/icon-192.png" "$WORK_DIR/res/mipmap-xxhdpi/ic_launcher.png"
cp "$ROOT_DIR/icons/icon-192.png" "$WORK_DIR/res/mipmap-xhdpi/ic_launcher.png"

# 3. Compile & link resources with aapt2
"$BUILD_TOOLS/aapt2" compile --dir "$WORK_DIR/res" -o "$WORK_DIR/compiled/res.zip"
"$BUILD_TOOLS/aapt2" link \
  -I "$ANDROID_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  -A "$WORK_DIR/assets" \
  --java "$WORK_DIR/gen" \
  -o "$WORK_DIR/unsigned.apk" \
  "$WORK_DIR/compiled/res.zip"

# 4. Compile Java sources targeting Java 11 bytecode (supported by d8)
find "$ANDROID_DIR/src" "$WORK_DIR/gen" -name "*.java" > "$WORK_DIR/sources.txt"
javac --release 11 -cp "$ANDROID_JAR" -d "$WORK_DIR/classes" @"$WORK_DIR/sources.txt"

# 5. Convert class files to DEX with d8
CLASS_FILES="$(find "$WORK_DIR/classes" -name "*.class")"
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 24 --output "$WORK_DIR/dex" $CLASS_FILES

# 6. Add classes.dex into APK
(cd "$WORK_DIR/dex" && zip -q -u "$WORK_DIR/unsigned.apk" classes.dex)

# 7. Align APK
"$BUILD_TOOLS/zipalign" -f -p 4 "$WORK_DIR/unsigned.apk" "$WORK_DIR/aligned.apk"

# 8. Create persistent signing keystore if not present & sign APK
KEYSTORE="$ANDROID_DIR/rentdiary-release.keystore"
KEY_PASS="${RENTDIARY_KEYSTORE_PASS:-rentdiary123}"
if [[ ! -f "$KEYSTORE" ]]; then
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass "$KEY_PASS" \
    -keypass "$KEY_PASS" \
    -alias rentdiary \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=RentDiary, OU=Personal, O=RentDiary, L=City, S=State, C=IN" >/dev/null 2>&1
fi

OUT_APK="$ROOT_DIR/RentDiary.apk"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass "pass:$KEY_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --ks-key-alias rentdiary \
  --out "$OUT_APK" \
  "$WORK_DIR/aligned.apk"

"$BUILD_TOOLS/apksigner" verify --verbose "$OUT_APK" | head -n 10
ls -lh "$OUT_APK"
