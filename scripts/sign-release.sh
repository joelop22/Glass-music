#!/usr/bin/env bash
# Sign an already compiled APK with the permanent, privately backed-up key.
set -euo pipefail
: "${GLASS_RELEASE_KEYSTORE:?Set the permanent keystore path}"
: "${GLASS_RELEASE_PASSWORD:?Set the keystore password}"
: "${ANDROID_HOME:?Set Android SDK path}"
unsigned=${1:-app/build/outputs/apk/release/app-release-unsigned.apk}
output=${2:-app/build/outputs/apk/release/GLASS-release.apk}
build_tools="$ANDROID_HOME/build-tools/35.0.0"
certificate=$(mktemp)
trap 'rm -f "$certificate"' EXIT
keytool -exportcert -alias glass-release -keystore "$GLASS_RELEASE_KEYSTORE" -storepass:env GLASS_RELEASE_PASSWORD -file "$certificate"
python3 scripts/verify-signing.py "$certificate"
"$build_tools/zipalign" -c -P 16 4 "$unsigned"
"$build_tools/apksigner" sign --ks "$GLASS_RELEASE_KEYSTORE" --ks-key-alias glass-release --ks-pass env:GLASS_RELEASE_PASSWORD --key-pass env:GLASS_RELEASE_PASSWORD --v4-signing-enabled false --out "$output" "$unsigned"
"$build_tools/apksigner" verify --verbose --print-certs "$output"
