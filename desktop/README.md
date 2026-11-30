# GLASS for Windows 0.1.0

A small Windows 10/11 x64 Spotify companion built with Tauri 2, Rust and the system WebView2 runtime. Spotify desktop plays the audio. GLASS provides the dark glass interface, library, search, likes, playlists, playback, device selection, a floating mini-player, system-tray controls and a native sleep timer.

## Install and connect

1. Extract the delivered GLASS-Windows-v0.1.0.zip and run its setup executable. Installation is per Windows user; the installer can download Microsoft's WebView2 bootstrapper if the runtime is missing.
2. In your existing Spotify developer app, keep `glassmusic://callback` for Android and add **`http://127.0.0.1:43821/callback`** for Windows. Enable Web API and save. A new Client ID is not required.
3. Open GLASS → Settings, paste the existing Client ID and choose Connect Spotify. Sign in in your normal browser. No Client Secret is needed.
4. Open the installed Spotify desktop app and play a song. GLASS controls the active Spotify device. Use Listen on to select the PC if another device is active.

Spotify Premium and the developer app's Users and Access permissions are required. This Windows companion uses the official Web API; Android App Remote is not available on Windows. No Spotify login or Dashboard account has been accessed during development.

## Daily use

- Previous, play/pause, next, shuffle, repeat, seek and supported-device volume operate on Spotify. Space toggles playback when you are not typing. Ctrl+K opens search.
- Likes and playlist creation/additions save to your Spotify account. Collections automatically retrieve remaining pages; no manual Load more button. Unsupported or inaccessible playlist entries are skipped with a visible status. Spotify may expose metadata only for playlists you do not own or collaborate on.
- The title-bar mini-player button opens a resizable floating window. It is always on top by default; Settings can change that. Closing the mini-player destroys that window. No mini-player WebView is created until requested.
- Closing the main window hides it to the system tray by default. Tray actions open GLASS, open the mini-player, control playback, cancel the sleep timer or quit. Turning off Close to system tray makes closing exit the app.
- Set the sleep timer to 5/15/30/45/60/90 minutes or a custom 1–720 minutes. It runs natively while GLASS is in the tray, targets the same Spotify device, and cancels on disconnect/exit. The PC must remain awake and online. Timers more than 90 seconds late after sleep/resume expire without pausing unrelated later playback. A failed pause is reported rather than silently retried much later. Closing GLASS entirely cancels the timer; it does not survive an app restart.
- A hue slider controls the accent. Reduce effects is enabled by default. Static reflected borders and gradients provide the glass appearance without continuous blur animations.

## Small by design, measured after install

Uses the installed Evergreen WebView2 runtime rather than shipping Chromium. No React runtime, Node sidecar, audio decoder or duplicate Spotify player is bundled. Hidden windows do not fetch playback; visible windows share a short playback cache. Playing state refreshes every 5 seconds, paused state every 15 seconds, with bounded retry after rate limits. Progress animates locally once a second. The mini-player does not fetch catalogue/library data. Library metadata stays in memory rather than a new database. No autostart is enabled.

Installer size is measured in the delivered package. Memory consumption depends on WebView2, the library and window count. It has not been benchmarked on Joel's i3/4GB PC. Running Spotify alongside GLASS still uses resources.

## Security and permissions

Sign-in uses PKCE S256 with random state and a temporary loopback-only callback listener, bounded reads and a 180-second timeout. Refresh credentials are stored in Windows Credential Manager; access tokens stay in Rust memory. Frontend JavaScript never receives tokens. Preferences contain the public Client ID and appearance/window settings only. Disconnect removes the stored credential and clears the visible account data. API calls use a closed operation list, HTTPS, no redirects, current 2026 library/playlist endpoints and search limit 10. No notification reading, wallpaper access, general shell/HTTP bridge, client secret or telemetry is added.

This initial personal Windows build is **not Authenticode signed**; Windows may show an unknown-publisher/SmartScreen message. Check the included SHA-256 against the supplied installer. The Android signing key is not used for Windows.

## Build and verify

Requires Windows, Rust stable, Visual Studio C++ desktop build tools, WebView2 and Node 24.

```sh
cd desktop
npm ci --ignore-scripts
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml
npm run build
```

`npm run dev` uses the same native host and packaged static UI. UI review uses explicitly labelled illustrative demo data at `?demo=1` and `?mini=1&demo=1`; normal application launches use real Spotify data after sign-in. To review with Playwright, install Playwright locally without changing the lockfile and run `npm run review`.

Windows CI builds the real x64 NSIS installer, runs Rust policy/security tests, runs JS behaviour tests and smoke-tests the native process/WebView onboarding. Linux CI checks desktop and mini-player layouts. Live authenticated Spotify, tray interactions, sleep/resume and actual PC performance still need user-device checks.

Primary references: [Tauri Windows installer](https://v2.tauri.app/distribute/windows-installer/), [Tauri tray](https://v2.tauri.app/learn/system-tray/), [Spotify PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow), [Spotify redirects](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri), [Spotify 2026 migration](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide).
