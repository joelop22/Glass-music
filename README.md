# GLASS Music

Personal Android Spotify companion with a dark glass interface, Spotify library sync and home-screen widgets.

**v0.2 status:** upgrade source prepared. In-place installation is blocked because the v0.1.1 private signing key was not retained by the original workflow. See [UPGRADE.md](UPGRADE.md) for the exact blocker, current feature scope and installation boundary. The installed app remains unchanged.

## What it does

Browse your Spotify collection, search songs/albums/artists, control playback inside GLASS, save/unsave tracks, manage playlists, view queue and choose Spotify devices. Spotify remains the audio engine and owner of the system media session.

Two native glass-style home-screen widgets control the real Spotify session with optional notification access. Lock-screen controls and Origin Island use Spotify/OriginOS support; a separate GLASS-branded Island is not implemented.

## Build and tests

Requirements: JDK 17, Android SDK platform/build-tools 35, Node 24 and Python 3.

```sh
bash scripts/prepare-sdk.sh
npm ci --ignore-scripts
npm test
python3 -m unittest discover -s tests -p '*_test.py'
./gradlew :app:testReleaseUnitTest :app:assembleRelease :app:lintRelease
```

The release APK is intentionally **unsigned** unless `GLASS_UPDATE_KEYSTORE` identifies the recovered original keystore. CI verifies that key against the existing certificate before enabling a signed build. CI never generates replacement signing keys.

An unsigned validation APK cannot update the installed app. No reinstall or replacement installation is authorised for this work.

## Spotify connection

- Package: `in.joel.glass`
- Redirect: `glassmusic://callback`
- Client ID: entered in the app, never a Client Secret.
- Current sign-in data uses the existing Android Keystore encryption and private preferences.
- The account will need one-time consent for library and playlist write scopes when v0.2 can be installed.
- Library writes use current URI-based `/me/library` endpoints; playlist contents use `/playlists/{id}/items`.
- New playlists default to private. Public playlist creation requires explicit selection in the form.
- Spotify account, quota and playlist ownership restrictions remain applicable.

The older [PHONE-SETUP.md](PHONE-SETUP.md) describes the v0.1 prototypes; do not use its static v0.1.0 fingerprint for v0.1.1.

## UI development

```sh
python3 -m http.server 4173 --directory app/src/main/assets
```

Open `http://localhost:4173/?demo=1` for an explicitly labelled design preview with illustrative, isolated music data. The installed app never enables demo mode and never treats illustrative data as account content. There are no remote scripts, fonts, ads or analytics.

## Important boundaries

The official Spotify Android SDK controls the installed Spotify app; it does not supply a separate native streaming engine. Spotify controls its listening history and minute calculations. GLASS does not generate listening metrics or guarantee Wrapped totals.

Spotify's developer policy limits apps that replace its core experience. GLASS is a personal companion providing custom controls and widgets; additional catalogue features remain subject to developer permissions and policy. Check the official documentation before expanding or distributing it.

Official references:

- https://developer.spotify.com/documentation/android
- https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide
- https://developer.spotify.com/policy
- https://developer.android.com/studio/publish/app-signing
