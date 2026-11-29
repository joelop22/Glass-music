# Install GLASS on your phone

The first Android APK is ready. [Successful build and download artifact](https://github.com/joelop22/Glass-music/actions/runs/46215161840).

## 1. Install

Download the GLASS-Android artifact from that build while signed into GitHub, extract the ZIP and open app-debug.apk on your phone. If Android asks, allow installation for the browser or file manager you used. Spotify must also be installed and signed in with your Premium account.

This build passed compilation, Android lint and four music-data tests. Playback has not yet been tested on a physical phone.

## 2. Register with Spotify

Open https://developer.spotify.com/dashboard and create a personal app. Select Android and Web API. Add:

| Setting | Value |
| --- | --- |
| Redirect URI | `glassmusic://callback` |
| Android package name | `in.joel.glass` |
| Android SHA-1 | `E0:88:BF:05:65:F0:FB:16:83:CE:1D:38:06:5E:EF:56:33:B6:6C:C6` |

The fingerprint above belongs specifically to the APK built from commit `cc6c383fdf5d07dbaed7d24629a8e2faf5efde70`, run `46215161840`. Save the Dashboard settings. If Spotify asks for an allowed user, add your own account.

Copy the **Client ID**, not the Client Secret. No password or Client Secret should be entered in GLASS.

## 3. Connect

1. Open GLASS and tap the profile button at the top right.
2. Paste and save the Client ID.
3. Tap **Connect player** and approve the Spotify connection.
4. Tap **Sign in for search & playlists**. Complete Spotify sign-in in your browser and allow it to return to GLASS.
5. Open Search, find a song and tap it. Spotify handles the audio in the background.

Both player connection and catalogue sign-in are needed. Favourites in GLASS are local bookmarks; they do not change Spotify liked songs.

## If something fails

- Player connection: verify package, Client ID and the exact SHA-1 above; open Spotify once and check that you are signed in.
- Sign-in cannot return: check the redirect URI exactly, including the scheme and spelling.
- Search or playlist access denied: verify Dashboard user access; Spotify development apps have catalogue and playlist restrictions.
- App closes or looks wrong: note what you tapped and your Android version so the prototype can be fixed.

## Before building an update

The first build uses a generated debug key. Future builds generate a new key unless you configure the private `DEBUG_KEYSTORE_BASE64` repository secret described in README. A different key means a new fingerprint and cannot update this first installation in place. Set up stable signing before you begin keeping a large favourites collection.

APK SHA-256: `17ff0cd32a084b4e969fcdbc38f16458a52cb2943deb4521b20c0ecee18f9db9`.
