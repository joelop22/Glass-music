"use strict";
window.GlassDemo = (() => {
  const enabled = new URLSearchParams(location.search).has("demo");
  function picture(a, b, c) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="205" cy="86" r="38" fill="${c}"/><path d="M-20 220Q70 100 155 225T330 170V310H0Z" fill="${a}" opacity=".7"/><path d="M-20 270Q80 170 190 260T330 210V310H0Z" fill="${b}" opacity=".8"/></svg>`;
    return "data:image/svg+xml;base64," + btoa(svg);
  }
  const images = [
    picture("#92b9bc", "#203443", "#e2d5a0"),
    picture("#643c7e", "#1d172e", "#a597bc"),
    picture("#bb7e45", "#2c1b20", "#f2b886"),
    picture("#476d8c", "#172031", "#a0c4ce"),
    picture("#407569", "#182f30", "#aecac0"),
    picture("#754858", "#222236", "#c7989f"),
  ];
  const makeId = (n) => String(n).padStart(22, "0"),
    album = (n, name) => ({
      id: makeId(100 + n),
      uri: "spotify:album:" + makeId(100 + n),
      name,
      artists: [{ name: "Aster Lane" }],
      images: [{ url: images[n % images.length] }],
    }),
    song = (n, name) => ({
      id: makeId(n),
      type: "track",
      uri: "spotify:track:" + makeId(n),
      name,
      artists: [{ name: n % 2 ? "Aster Lane" : "The Still Hours" }],
      duration_ms: 258000,
      album: album(n % 6, "In Between"),
    });
  const songs = [
    "Blue Hour",
    "Somewhere, Slowly",
    "A Little Further",
    "After the Rain",
    "Quiet Company",
    "The Long Way Home",
    "Coastline",
    "Soft Landing",
  ].map((name, n) => song(n + 1, name));
  const playlists = [
    "Evening drive",
    "In the quiet",
    "Sunday slow",
    "After hours",
    "On repeat",
    "A little closer",
  ].map((name, n) => ({
    id: makeId(200 + n),
    uri: "spotify:playlist:" + makeId(200 + n),
    name,
    owner: { id: "joel-demo", display_name: "Joel" },
    images: [{ url: images[n] }],
    items: { total: 8 },
  }));
  let playing = true,
    position = 102000,
    hue = 190,
    sleep = { deadline: 0 },
    saved = new Set([songs[0].uri]);
  async function invoke(command, args = {}) {
    if (!enabled) throw new Error("Preview is disabled.");
    if (command === "bootstrap")
      return {
        connected: true,
        preferences: {
          hue,
          clientId: "a".repeat(32),
          reduceEffects: true,
          closeToTray: true,
          alwaysOnTop: true,
        },
        sleep,
        redirect: "http://127.0.0.1:43821/callback",
      };
    if (command === "preferences") {
      hue = args.prefs.hue;
      return args.prefs;
    }
    if (command === "sleep_timer") {
      sleep = {
        deadline: args.minutes ? Date.now() + args.minutes * 60000 : 0,
        message: args.minutes ? "" : "Sleep timer cancelled.",
      };
      return sleep;
    }
    if (command === "sign_in") return { connected: true };
    if (command !== "spotify") return null;
    const { action, payload = {} } = args;
    const list = (items) => ({
      items,
      total: items.length,
      offset: payload.offset || 0,
      next: null,
    });
    switch (action) {
      case "profile":
        return { id: "joel-demo", display_name: "Joel Shajan" };
      case "current":
        return {
          item: songs[0],
          is_playing: playing,
          progress_ms: position,
          device: {
            id: "desktop-demo",
            name: "This PC",
            type: "Computer",
            is_active: true,
            volume_percent: 56,
            supports_volume: true,
          },
          shuffle_state: false,
          repeat_state: "off",
        };
      case "playlists":
        return list(playlists);
      case "recent":
        return list(songs.map((track) => ({ track })));
      case "liked":
        return list(songs.map((track) => ({ track })));
      case "playlistItems":
        return list(songs.map((item) => ({ item })));
      case "albumTracks":
        return list(songs);
      case "album":
        return album(0, "In Between");
      case "albums":
        return list(
          [0, 1, 2, 3].map((n) => ({
            album: album(
              n,
              ["In Between", "Moonlight Studies", "Amber Skies", "Fragments"][
                n
              ],
            ),
          })),
        );
      case "artistAlbums":
        return list([album(0, "In Between"), album(3, "Fragments")]);
      case "search":
        return {
          [payload.type + "s"]: {
            items:
              payload.type === "track"
                ? songs
                : payload.type === "album"
                  ? [album(0, "In Between"), album(1, "Moonlight Studies")]
                  : [
                      {
                        id: makeId(700),
                        name: "Aster Lane",
                        images: [{ url: images[0] }],
                      },
                    ],
          },
        };
      case "contains":
        return [saved.has(payload.uri)];
      case "like":
        saved.add(payload.uri);
        return null;
      case "unlike":
        saved.delete(payload.uri);
        return null;
      case "createPlaylist":
        return { ...playlists[0], name: payload.name };
      case "queue":
        return { currently_playing: songs[0], queue: songs.slice(1) };
      case "devices":
        return {
          devices: [
            {
              id: "desktop-demo",
              name: "This PC",
              type: "Computer",
              is_active: true,
            },
            {
              id: "phone-demo",
              name: "iQOO Z10x",
              type: "Smartphone",
              is_active: false,
            },
          ],
        };
      case "toggle":
        playing = !playing;
        return null;
      case "pause":
        playing = false;
        return null;
      case "play":
        playing = true;
        return null;
      case "seek":
        position = payload.position;
        return null;
      default:
        return null;
    }
  }
  return { enabled, invoke };
})();
