# GLASS

A personal Android listening companion with a dark frosted-glass interface. Spotify plays the music on your phone; GLASS supplies the controls and browsing interface. No hosting subscription, audio proxy or Client Secret.

**Status: installable prototype.** The Android APK build, Android lint checks and all four music-data tests passed on GitHub Actions. Live Spotify authorisation, screen rendering and playback still need testing on your phone. See [PHONE-SETUP.md](PHONE-SETUP.md) for installation and the exact signing fingerprint for the first APK. This is not a promise of feature parity with Spotify.

## Included

- Home, catalogue track search (10 results per request), your Spotify playlists with pagination, and Now Playing.
- Play/pause, previous/next, seek, shuffle and repeat through the official installed Spotify app.
- Local favourites stored in the app's WebView storage. These do not change your Spotify liked songs.
- Official Spotify link playback, artwork and current track updates.
- OAuth Authorization Code + PKCE for search and playlists. Credentials are entered only on Spotify's sign-in page.
- OAuth state verification, short-lived PKCE state, refresh handling and Android Keystore encrypted tokens. No tokens are exposed to the UI.
- A bundled interface with no remote scripts, fonts, analytics, ad SDK or application server.
- GitHub Actions APK build and signing fingerprint report.

## Build with GitHub

1. Put this project's contents at the root of a **private** repository with default branch `main`. Include `.github/workflows/android.yml` and preserve the executable flag on `gradlew`.
2. Open Actions → Build Android APK. A push to `main` builds automatically; `workflow_dispatch` also supports manual runs.
3. When the build passes, download the `GLASS-Android` artifact. Extract it and install `app-debug.apk` on your Android phone. Android may ask you to allow installation from your browser or file manager.
4. Keep `signing-report.txt` for the Spotify setup below. The SHA-1 under the `debug` variant is the one to register.

### Stable signing for updates

Without the optional `DEBUG_KEYSTORE_BASE64` Actions secret, each fresh runner creates a different debug key. The first APK can be installed and its SHA-1 registered, but a subsequent build requires a new Spotify fingerprint and cannot update the old installation in place. Uninstalling loses local favourites.

Before regular use, create a private debug keystore **locally**, then save its Base64 encoding as the repository Actions secret `DEBUG_KEYSTORE_BASE64`. Never commit or publish the keystore. Use Android's standard debug credentials (`android`/`android`, alias `androiddebugkey`) for this prototype. On Windows PowerShell:

```powershell
keytool -genkeypair -keystore glass-debug.keystore -storepass android -keypass android -alias androiddebugkey -dname "CN=Android Debug,O=Android,C=US" -keyalg RSA -keysize 2048 -validity 10000
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\glass-debug.keystore")) | Set-Clipboard
```

Paste the clipboard directly into GitHub's Actions secret form; do not send it in chat. Use the same secret for subsequent builds. This is a development APK, not production release signing.

## One-time Spotify setup

You need Spotify installed and logged into your Premium account.

1. At https://developer.spotify.com/dashboard create an application for this personal prototype. Select **Android** and **Web API**.
2. Add the exact redirect URI `glassmusic://callback`.
3. In the Android settings add package `in.joel.glass` and the debug SHA-1 from `signing-report.txt` for the APK you installed.
4. Copy the **Client ID**, a public 32-character identifier. Never copy the Client Secret into this app.
5. Open GLASS → top-right profile button → Settings. Paste and save the Client ID.
6. Tap **Connect player** and approve Spotify's App Remote connection.
7. Tap **Sign in for search & playlists**. Authorise your Spotify account in the browser. It should return to GLASS.
8. Search a song and tap it. Spotify handles the audio, including background playback and lock-screen controls. GLASS disconnects its remote UI when backgrounded and reconnects when resumed after connecting in the same session.

If the Dashboard uses a user allowlist, add your Spotify account. Account, territory, endpoint, playlist ownership and development-mode restrictions still apply. GLASS cannot make unavailable Spotify content playable.

If you receive a 403, verify account access and scopes; some Spotify-owned or third-party playlist contents are restricted in development mode. If the player connection fails, recheck package and signing fingerprint. Search and playback are separate connections, so both setup buttons are needed.

## Build locally

Requirements: JDK 17, Android SDK platform 35 and build tools, Node 20+ for tests. Set `ANDROID_HOME` or `sdk.dir` in an ignored `local.properties` file.

```sh
bash scripts/prepare-sdk.sh
node --test tests/*.test.mjs
./gradlew :app:assembleDebug :app:lintDebug
./gradlew :app:signingReport
```

On Windows use `gradlew.bat`; the SDK AAR can be downloaded manually from the official release link in `scripts/prepare-sdk.sh` into `app/libs/`.

To inspect the UI separately:

```sh
python -m http.server 4173 --directory app/src/main/assets
```

Open http://localhost:4173 on that computer. This is an honest design preview: it has no fake songs or simulated streaming. The Android bridge provides Spotify functionality only inside the APK.

## Limits and permissions

Spotify's policy restricts apps that mimic or replace its core experience without prior written permission. This is a personal companion prototype; Premium alone does not waive platform rules. Review the applicable policy before expanding this into a replacement client or distributing it.

- No extraction of Spotify downloads or audio, no offline music storage and no bypass of Spotify permissions.
- No claim to reproduce Spotify recommendations, lyrics, downloads or its complete library UI.
- Spotify must remain installed and available. No separate GLASS background audio service is needed.
- Only internet permission is requested; no storage or notification-listener access.
- Artwork and music metadata come from Spotify. Local favourites remain until removed, app data is cleared, or the app is uninstalled. Disconnect clears encrypted OAuth credentials but retains local favourites. Disconnecting locally does not revoke the app at Spotify; revoke separately from Spotify account app settings if needed.
- Third-party Spotify SDK and Gradle wrapper remain subject to their respective licenses; the AAR is fetched from Spotify's official release and SHA-256 verified during builds.

## References

- https://developer.spotify.com/documentation/android/tutorials/getting-started
- https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow
- https://developer.spotify.com/documentation/web-api/references/changes/february-2026
- https://developer.spotify.com/policy
