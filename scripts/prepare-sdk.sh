#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p app/libs
curl --fail --location --retry 3 'https://github.com/spotify/android-sdk/releases/download/v0.8.0-appremote_v2.1.0-auth/spotify-app-remote-release-0.8.0.aar' -o app/libs/spotify-app-remote-release-0.8.0.aar
echo 'b5a6dd880eaf01f63a871cba9ef7af77c341f8a94ffc8fdf2e9021f9a9d4c198  app/libs/spotify-app-remote-release-0.8.0.aar' | sha256sum --check
