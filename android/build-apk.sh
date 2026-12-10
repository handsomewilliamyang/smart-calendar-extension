#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SDK_DIR="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="${SDK_DIR}/build-tools/35.0.0"
PLATFORM_JAR="${SDK_DIR}/platforms/android-35/android.jar"

OUT_DIR="${SCRIPT_DIR}/build"
GEN_DIR="${OUT_DIR}/gen"
OBJ_DIR="${OUT_DIR}/obj"
RES_ZIP="${OUT_DIR}/res.zip"
DEX_DIR="${OUT_DIR}/dex"
KEYSTORE="${OUT_DIR}/smartcal-release.keystore"

APK_UNALIGNED="${OUT_DIR}/SmartCalendar-unaligned.apk"
APK_ALIGNED="${OUT_DIR}/SmartCalendar-aligned.apk"
APK_FINAL="${OUT_DIR}/SmartCalendar-v1.7.0.apk"

rm -rf "${GEN_DIR}" "${OBJ_DIR}" "${DEX_DIR}" "${RES_ZIP}" "${APK_UNALIGNED}" "${APK_ALIGNED}" "${APK_FINAL}"
mkdir -p "${GEN_DIR}" "${OBJ_DIR}" "${DEX_DIR}"

echo "[1/6] Compiling Android resources with aapt2..."
"${BUILD_TOOLS}/aapt2" compile --dir "${SCRIPT_DIR}/res" -o "${RES_ZIP}"

echo "[2/6] Linking resources and generating R.java..."
"${BUILD_TOOLS}/aapt2" link \
  -o "${APK_UNALIGNED}" \
  -I "${PLATFORM_JAR}" \
  --manifest "${SCRIPT_DIR}/AndroidManifest.xml" \
  --java "${GEN_DIR}" \
  --auto-add-overlay \
  "${RES_ZIP}"

echo "[3/6] Compiling Java sources..."
mapfile -t JAVA_FILES < <(find "${SCRIPT_DIR}/src" "${GEN_DIR}" -name '*.java')
javac --release 11 \
  -classpath "${PLATFORM_JAR}" \
  -d "${OBJ_DIR}" \
  "${JAVA_FILES[@]}"

echo "[4/6] Converting bytecode to DEX with d8..."
mapfile -t CLASS_FILES < <(find "${OBJ_DIR}" -name '*.class')
"${BUILD_TOOLS}/d8" \
  --min-api 24 \
  --lib "${PLATFORM_JAR}" \
  --output "${DEX_DIR}" \
  "${CLASS_FILES[@]}"

echo "[5/6] Packaging classes.dex and aligning APK..."
(cd "${DEX_DIR}" && zip -q -u "${APK_UNALIGNED}" classes.dex)
"${BUILD_TOOLS}/zipalign" -f -p 4 "${APK_UNALIGNED}" "${APK_ALIGNED}"

echo "[6/6] Signing APK with apksigner..."
if [[ ! -f "${KEYSTORE}" ]]; then
  keytool -genkeypair \
    -keystore "${KEYSTORE}" \
    -storepass smartcal2026 \
    -keypass smartcal2026 \
    -alias smartcal \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=SmartCalendar, OU=Personal, O=WilliamYang, L=Taipei, C=TW" >/dev/null 2>&1
fi

"${BUILD_TOOLS}/apksigner" sign \
  --ks "${KEYSTORE}" \
  --ks-key-alias smartcal \
  --ks-pass pass:smartcal2026 \
  --key-pass pass:smartcal2026 \
  --out "${APK_FINAL}" \
  "${APK_ALIGNED}"

"${BUILD_TOOLS}/apksigner" verify --verbose "${APK_FINAL}" | head -n 6
ls -lh "${APK_FINAL}"
echo "Build succeeded: ${APK_FINAL}"
