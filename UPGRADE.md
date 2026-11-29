# GLASS v0.2 — update preparation

This branch implements the next GLASS release. It keeps Android package `in.joel.glass`, WebView origin `https://glass.local`, encrypted preference names and Android Keystore alias unchanged. Version code increases from 2 to 20. Existing local favourites are preserved as Device bookmarks; hearts in the new player save to Spotify.

## Installation is blocked by the missing original signing key

The v0.1.1 workflow generated a temporary debug keystore because `DEBUG_KEYSTORE_BASE64` was empty. The original artifact contains the APK and its public signing report, but no keystore. A SHA-1 or an installed APK cannot be used in place of the private key to sign an update.

The installed v0.1.1 certificate is:

```text
AD:9E:21:3C:28:80:B1:7B:5E:34:5F:1E:FA:35:F6:1E:F5:A4:99:3B
```

The workflow validates source, tests and an **unsigned** release APK. This is a compilation artifact, not an installable update. It no longer creates a new signing key.

Only if the original `androiddebugkey` keystore is recovered can it be configured securely as repository Actions secret `DEBUG_KEYSTORE_BASE64`. Do not commit it or paste its contents into chat. CI exports its public certificate and requires an exact match with `signing/installed-v0.1.1.sha1` before signing any update. A missing key skips publication; a mismatched key fails the gate. The final signed APK is also verified before upload.

No APK installation, removal, data clearing, app replacement or package-name change has been performed on the user's phone. No new signing key has been generated for this branch. Do not merge or describe the unsigned artifact as an installable in-place update.

## Implemented

- A rebuilt dark glass interface with Home, Search, Library, collection pages, Now Playing, queue, devices, playlist sheets, and widget settings.
- Real Spotify-backed like/unlike, saved tracks, create private/public playlist, rename, add track, remove a song after confirming that Spotify may remove all its occurrences in that playlist, and reorder tracks with snapshot IDs.
- Search for songs, albums and artists, paginated album/playlist contents, recent Spotify playback and playlist-context playback.
- Existing account data and local bookmarks preserved. No automatic transfer of local bookmarks into Spotify; the user can save them using song options.
- API writes are only initiated by explicit in-app actions. The UI confirms only server-confirmed success. Failed likes stay unsaved; duplicate create submissions are blocked. Errors do not trigger blind retries of playlist creation.
- Current Spotify playback and widgets share a current-state cache, not a separate audio engine or listening-statistics system.
- Two native Android home-screen widgets: compact and expanded, tinted translucent backgrounds, artwork, play/pause, previous/next, and tap to open GLASS. The expanded widget has a running elapsed timer and a snapshot progress bar.
- Optional notification access allows a system media controller to observe/control only Spotify's active session while GLASS is closed. Access is requested only through the user's Settings action. No accessibility service, root or overlay permission.
- Spotify retains the system media session for lock-screen controls and any existing Origin Island support. No duplicate GLASS media session is created. A separately branded Origin Island integration is not implemented and remains firmware-dependent.
- Account tokens stay encrypted with the existing Android Keystore key; no tokens are passed to JavaScript. Logout/client changes invalidate in-flight account responses and token saves.

## One-time permission upgrade (after a compatible APK can be installed)

Keep the existing Client ID and Android registration. In GLASS Settings, choose Enable Spotify sync to consent to the added library/playlist/playback scopes. This does not require a new developer app or fingerprint when the original signing key is used.

Pin compact/expanded widgets from GLASS's widget page or your launcher. Optional media access is needed for live widget controls when the app is closed. Lock-screen and Origin Island appearance remains controlled by Spotify and OriginOS.

## Validation

Local/CI checks include JavaScript parsing, 14 Node core/UI tests, two signing-gate tests, eight native request tests, Android release compilation and Android lint. UI tests use isolated mock responses; they never change a real Spotify account.

Physical iQOO Z10x verification is still required for widget placement, permission revocation/regrant, Bluetooth, audio interruptions, background lifetime, lock screen, reconnect and Origin Island rendering. Live Spotify write permissions and development-mode restrictions must also be verified on the account after installing a correctly signed update.

## Architecture

`MainActivity` retains the working App Remote connection and encrypted PKCE token flow. The bundled WebView UI is rebuilt without a framework migration that would discard the original app storage. `SpotifyRequests` constructs a closed set of API requests and validates IDs, positions and write payloads. `SpotifyMediaListener` observes only Spotify's system session. `MediaState` stores only current metadata/artwork; `GlassWidget` renders it through Android RemoteViews.

No browser streaming SDK, scraped audio, audio downloads, fake listen counts or duplicate audio players are used.
