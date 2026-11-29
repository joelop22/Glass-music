# Install GLASS v0.2.0

Use **GLASS-v0.2.0.apk**, the signed installer delivered in the conversation. Do not use `app-release-unsigned.apk` or older APKs.

1. Download the signed installer before removing your existing GLASS. Save any local bookmarks you need; the one-time reinstall clears GLASS settings/bookmarks/sign-in.
2. Uninstall the old GLASS, then open the new signed APK. Allow installation from your browser/file manager if Android asks. Spotify itself stays installed.
3. In your existing Spotify Developer Dashboard app, add Android package `in.joel.glass` and this **new** SHA-1, then click Add and Save:

```text
F2:6C:07:B7:B1:BC:30:79:81:C9:9F:B8:F4:D8:78:E6:3C:F0:ED:98
```

4. Keep redirect `glassmusic://callback`. Keep the same Spotify Client ID; never paste a Client Secret into GLASS.
5. Open GLASS Settings, save your Client ID, connect the player, and enable Spotify sync/sign in for library and playlist permissions.
6. Add GLASS widgets from your launcher's widget picker. In GLASS widget settings, enable optional media access for controls while the app is closed.

The Spotify account library remains in your Spotify account. The app has an in-app player interface; Spotify supplies playback and owns lock-screen controls. A separate GLASS Origin Island is not implemented.

Keep **GLASS-permanent-signing-backup.zip** private and save a second copy. It contains the key required for every future update. Future updates can install over this v0.2 release when signed with the same key and a higher version code. GitHub automatic signing needs the two Actions secrets described in the backup; it has not been configured automatically.

Installer SHA-256:

```text
446b34ee8e6b88e623f19345068f9464b4778ee250cf063fb176076df368f50d
```

The installer passed Android signature and alignment checks. Installation, widgets and live Spotify operations still require verification on the physical phone.
