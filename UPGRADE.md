# GLASS v0.2.1 — installation compatibility

This branch implements the next GLASS release. It keeps Android package `in.joel.glass`, WebView origin `https://glass.local`, encrypted preference names and Android Keystore alias unchanged. Version code increases from 2 to 20. Existing local favourites are preserved as Device bookmarks; hearts in the new player save to Spotify.

## v0.2.1 permission change

The owner reported Play Protect's sensitive-data installation block for v0.2.0. Google's guidance documents this block for internet-sideloaded apps that declare notification-listener access. That is the likely trigger, not a confirmed malware finding. v0.2.1 removes the listener service, its implementation and system-session fallback entirely. No notification, SMS, accessibility or privileged media-control access is requested. CI checks the final merged APK manifest as well as the source manifest.

Home-screen widgets now show saved snapshots and open the GLASS player when tapped. They do not provide direct background controls or live updates while GLASS is closed. The interface explicitly explains this limitation. The player, Spotify API library sync, queue and playlist features retain the previous implementation. Spotify remains responsible for playback and its system lock-screen/OriginOS display.

Version is 0.2.1/code 21 with the same pinned permanent release key as v0.2.0. If v0.2.0 installed, this can update it; an old v0.1.1 installation still requires the already approved one-time reinstall. Removing the sensitive permission does not guarantee Play Protect acceptance; a remaining block should be investigated or appealed, not worked around by disabling protection.

Official guidance: https://developers.google.com/android/play-protect/warning-dev-guidance

## One-time reinstall approved for v0.2

The original v0.1.1 private signing key was not retained by the old workflow. It cannot be recovered from an APK or its SHA-1. On 29 November 2026 the user approved one reinstall after this limitation was explained.

A permanent RSA 3072-bit release key has now been generated, and a private backup containing the keystore, password and public certificate has been saved for the owner. No private signing material is in this repository. The public release certificate is pinned in `signing/release.sha1`:

```text
F2:6C:07:B7:B1:BC:30:79:81:C9:9F:B8:F4:D8:78:E6:3C:F0:ED:98
```

The v0.2 APK was compiled and tested by CI at source commit `89a875b2dbfe1d6c732609ecebdbb58e70fe45f9`, then signed locally using this permanent key. The Android build-tools 35 apksigner verified APK v2/v3 signatures; zipalign verification passed. Package is `in.joel.glass`, version 0.2.0/code 20, minimum Android 8. The subsequent changes in this commit affect signing/release tooling and documentation only, not the application payload.

The first installation with the new key requires removing v0.1.1. Local bookmarks, settings and sign-in will be removed; Spotify's account library remains in Spotify. No removal or installation has been performed remotely. Future updates must keep this key, package and increasing version code. Never generate a new key per build.

Follow [INSTALL.md](INSTALL.md) for the signed installer and Spotify setup. The old certificate is retained in `signing/installed-v0.1.1.sha1` for historical reference only.

CI uploads validation reports and a public-certificate-encrypted signing input, never an installable unsigned APK. The latter is decrypted and signed privately for delivery when repository signing secrets are absent. Automatic signed publication requires the owner to configure repository Actions secrets `GLASS_RELEASE_KEYSTORE_BASE64` and `GLASS_RELEASE_PASSWORD` from the private backup. These secrets have **not** been configured automatically. Without them CI passes validation but publishes no installer. On pull requests it never loads the key. The signing script rejects any certificate that differs from `signing/release.sha1`.

## Implemented

- A rebuilt dark glass interface with Home, Search, Library, collection pages, Now Playing, queue, devices, playlist sheets, and widget settings.
- Real Spotify-backed like/unlike, saved tracks, create private/public playlist, rename, add track, remove a song after confirming that Spotify may remove all its occurrences in that playlist, and reorder tracks with snapshot IDs.
- Search for songs, albums and artists, paginated album/playlist contents, recent Spotify playback and playlist-context playback.
- Existing account data and local bookmarks preserved. No automatic transfer of local bookmarks into Spotify; the user can save them using song options.
- API writes are only initiated by explicit in-app actions. The UI confirms only server-confirmed success. Failed likes stay unsaved; duplicate create submissions are blocked. Errors do not trigger blind retries of playlist creation.
- Current Spotify playback and widgets share a current-state cache, not a separate audio engine or listening-statistics system.
- Two native Android home-screen widgets: compact and expanded, tinted backgrounds, saved artwork/progress and tap to open the GLASS player. The elapsed value is a snapshot, not a background timer.
- No notification-listener service, SMS/accessibility access, root or overlay permission. Playback commands use the already authorised Spotify App Remote connection while GLASS is open.
- Spotify retains the system media session for lock-screen controls and any existing Origin Island support. No duplicate GLASS media session is created. A separately branded Origin Island integration is not implemented and remains firmware-dependent.
- Account tokens stay encrypted with the existing Android Keystore key; no tokens are passed to JavaScript. Logout/client changes invalidate in-flight account responses and token saves.

## Spotify and widget setup

Register the permanent release SHA-1 above with package `in.joel.glass` under the existing Spotify developer app. Keep redirect `glassmusic://callback` and the existing Client ID. After installing, save the Client ID, connect the player, and enable Spotify sync to grant the library and playlist scopes.

Pin compact/expanded widgets from GLASS's widget page or your launcher. This version has no live background widget controls. Lock-screen and Origin Island appearance remains controlled by Spotify and OriginOS.

## Validation

Local/CI checks include JavaScript parsing, 14 Node core/UI tests, two signing-gate tests, eight native request tests, Android release compilation and Android lint. UI tests use isolated mock responses; they never change a real Spotify account.

Physical iQOO Z10x verification is still required for widget placement, permission revocation/regrant, Bluetooth, audio interruptions, background lifetime, lock screen, reconnect and Origin Island rendering. Live Spotify write permissions and development-mode restrictions must also be verified on the account after installing a correctly signed update.

## Architecture

`MainActivity` retains the working App Remote connection and encrypted PKCE token flow. The bundled WebView UI is rebuilt without a framework migration that would discard the original app storage. `SpotifyRequests` constructs a closed set of API requests and validates IDs, positions and write payloads. `MediaState` stores only current metadata/artwork; `GlassWidget` renders it through Android RemoteViews.

No browser streaming SDK, scraped audio, audio downloads, fake listen counts or duplicate audio players are used.
