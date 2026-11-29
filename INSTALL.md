# Install GLASS v0.2.1

Download the signed **GLASS-v0.2.1.zip** delivered in the conversation. Extract it in your file manager and open **GLASS-v0.2.1.apk**. Do not use older APKs, unsigned build intermediates or encrypted signing inputs.

This version removes notification-listener access after Play Protect blocked v0.2.0. It does not ask you to turn off Play Protect. Acceptance still needs testing on the phone.

- If permanent-key v0.2.0 already installed: open v0.2.1 as an update; do not uninstall.
- If prototype v0.1.1 is still installed: the already approved one-time uninstall/reinstall is needed because its old key was lost. Save local bookmarks first. Spotify itself stays installed.
- If GLASS is already uninstalled: install v0.2.1 directly.

In the existing Spotify Developer Dashboard app, add Android package `in.joel.glass` with the permanent release SHA-1 below, then click **Add** and **Save**. If already registered for v0.2.0, it is unchanged:

```text
F2:6C:07:B7:B1:BC:30:79:81:C9:9F:B8:F4:D8:78:E6:3C:F0:ED:98
```

Keep redirect `glassmusic://callback` and your existing Client ID. In GLASS Settings, save the Client ID, connect the player and enable Spotify sync. Never enter a Client Secret in the app.

Widgets show the last playback snapshot received by GLASS. Tapping any playback icon opens the in-app player; use that player's controls. This version does not monitor notifications or continuously update widgets in the background. Spotify supplies lock-screen controls and any supported Origin Island display.

Keep **GLASS-permanent-signing-backup.zip** private and save a second copy. It is still the same permanent key and is required for future updates. Automatic GitHub signing still needs the two private Actions secrets described in that backup.
