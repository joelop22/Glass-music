"use strict";
(() => {
  const C = window.GlassCore,
    $ = (id) => document.getElementById(id),
    mini = new URLSearchParams(location.search).has("mini"),
    demo = window.GlassDemo?.enabled;
  const invoke = (command, args = {}) =>
    window.__TAURI__?.core.invoke(command, args) ??
    (demo
      ? window.GlassDemo.invoke(command, args)
      : Promise.reject({
          message: "Open the GLASS Windows app to connect Spotify.",
        }));
  const request = (action, payload = {}) =>
    invoke("spotify", { action, payload });
  let prefs = {
      clientId: "",
      hue: 190,
      reduceEffects: true,
      closeToTray: true,
      alwaysOnTop: true,
    },
    connected = false,
    page = "home",
    profile = null,
    playlists = [],
    recent = [],
    p = C.player(null),
    observed = performance.now(),
    timer = { deadline: 0 },
    liked = new Set(),
    pollTimer,
    toastTimer,
    epoch = 0,
    collectionVersion = 0,
    collection = null,
    searchType = "track",
    queryVersion = 0,
    libraryKind = "playlists",
    polling = false,
    blockedUntil = 0,
    lastLike = "",
    refreshPromise = null;
  const icon = (el, name) => {
    el.replaceChildren(window.GlassIcon(name));
  };
  function icons(root = document) {
    root
      .querySelectorAll("[data-icon]")
      .forEach((el) => icon(el, el.dataset.icon));
  }
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function toast(error) {
    const message =
      typeof error === "string"
        ? error
        : error?.message || "That action could not be completed.";
    if (error?.retryAfter)
      blockedUntil = Date.now() + Number(error.retryAfter) * 1000;
    $("toast").textContent = message;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($("toast").hidden = true), 6500);
  }
  function run(fn) {
    return async (event) => {
      try {
        await fn(event);
      } catch (e) {
        toast(e);
      }
    };
  }
  function art(el, url) {
    el.replaceChildren();
    const safe = C.image(url);
    if (safe) {
      const img = document.createElement("img");
      img.src = safe;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.addEventListener(
        "error",
        () => {
          img.remove();
          icon(el, "music");
        },
        { once: true },
      );
      el.append(img);
    } else icon(el, "music");
  }
  function empty(el, message) {
    el.replaceChildren(node("p", "empty", message));
  }
  function button(label, action, cls = "secondary", symbol) {
    const b = node("button", cls, label);
    b.type = "button";
    if (symbol) {
      const span = node("span");
      icon(span, symbol);
      b.prepend(span);
    }
    b.onclick = run(action);
    return b;
  }
  function paintPrefs(value) {
    prefs = { ...prefs, ...value };
    document.documentElement.style.setProperty("--hue", String(prefs.hue));
    document.body.classList.toggle("reduced", prefs.reduceEffects);
    $("hue").value = prefs.hue;
    $("client-id").value = prefs.clientId;
    for (const [id, key] of [
      ["reduce-effects", "reduceEffects"],
      ["always-on-top", "alwaysOnTop"],
      ["close-to-tray", "closeToTray"],
    ])
      $(id).checked = prefs[key];
  }
  async function savePrefs() {
    const saved = await invoke("preferences", { prefs });
    paintPrefs(saved);
  }
  function sheet(title, content) {
    $("sheet-title").textContent = title;
    $("sheet-content").replaceChildren(content);
    if (!$("sheet").open) $("sheet").showModal();
  }
  function closeSheet() {
    $("sheet").close();
  }
  function navigate(target) {
    if (!$(target)?.classList.contains("page")) return;
    collectionVersion++;
    queryVersion++;
    page = target;
    document
      .querySelectorAll("main .page")
      .forEach((s) => (s.hidden = s.id !== page));
    document
      .querySelectorAll("nav [data-page]")
      .forEach((b) => b.classList.toggle("active", b.dataset.page === page));
    const names = {
      home: profile
        ? C.greeting(new Date().getHours()) +
          ", " +
          profile.display_name.split(" ")[0] +
          "."
        : "Make yourself at home.",
      search: "Find your next repeat.",
      library: "Your library.",
      collection: "A collection for every mood.",
      settings: "Your space. Your way.",
      profile: "Made for you.",
    };
    $("page-title").textContent = names[target];
    $("page-eyebrow").textContent =
      target === "home"
        ? "YOUR LISTENING SPACE"
        : target === "settings"
          ? "THE LITTLE DETAILS"
          : "GLASS / " + target.toUpperCase();
    $("main").scrollTop = 0;
    if (target === "library") loadLibrary();
    if (target === "search" && !$("search-results").children.length)
      empty(
        $("search-results"),
        "A song title. An artist. Start with whatever’s on your mind.",
      );
    if (target === "profile") paintProfile();
  }
  function paintProfile() {
    const name = profile?.display_name || "Your profile";
    $("profile-name").textContent = name;
    $("profile-avatar").textContent = name[0]?.toUpperCase() || "J";
    $("profile-status").textContent = connected
      ? "Connected to Spotify · your likes and playlists stay in sync."
      : "Connect Spotify to bring your music here.";
    $("profile-playlists").textContent = connected
      ? String(playlists.length)
      : "—";
  }
  function clearAccount() {
    epoch++;
    collectionVersion++;
    queryVersion++;
    connected = false;
    profile = null;
    playlists = [];
    recent = [];
    collection = null;
    liked.clear();
    lastLike = "";
    timer = { deadline: 0 };
    refreshPromise = null;
    for (const id of [
      "sidebar-playlists",
      "home-playlists",
      "home-recent",
      "library-results",
      "search-results",
      "collection-results",
      "queue-list",
      "queue-current",
    ])
      $(id).replaceChildren();
    $("now-panel").hidden = true;
    paintConnection();
    paintPlayer(null);
  }
  function paintConnection() {
    const name = profile?.display_name || "Your profile";
    $("sidebar-name").textContent = name;
    $("avatar").textContent = name[0]?.toUpperCase() || "J";
    $("connection-label").textContent = connected
      ? "Spotify connected"
      : "Connect Spotify";
    $("connect-card").hidden = connected;
    $("home-connected").hidden = !connected;
    $("disconnect").hidden = !connected;
    $("sign-in").textContent = connected
      ? "Reconnect Spotify"
      : "Connect Spotify";
    paintProfile();
  }
  function paintCards(el, items, kind) {
    const f = document.createDocumentFragment();
    for (const item of items) {
      const b = node("button", "music-card");
      b.type = "button";
      b.dataset.item = item.id;
      const cover = node("span", "artwork");
      art(cover, C.art(item));
      b.append(
        cover,
        node("strong", "", item.name || "Untitled"),
        node(
          "small",
          "",
          kind === "album"
            ? (item.artists || []).map((a) => a.name).join(", ")
            : item.owner?.display_name || "Playlist",
        ),
      );
      b.onclick = run(() =>
        kind === "artist" ? openArtist(item) : openCollection(kind, item),
      );
      f.append(b);
    }
    el.replaceChildren(f);
    if (!items.length)
      empty(el, "Nothing here yet. Your Spotify collection will appear here.");
  }
  async function toggleLike(t) {
    if (!t) throw new Error("Start a song first.");
    const was = liked.has(t.uri);
    await request(was ? "unlike" : "like", { uri: t.uri });
    if (was) liked.delete(t.uri);
    else liked.add(t.uri);
    paintHearts();
    document.querySelectorAll(".track-row [data-like-uri]").forEach((b) => {
      b.classList.toggle("liked", liked.has(b.dataset.likeUri));
      b.setAttribute(
        "aria-label",
        liked.has(b.dataset.likeUri)
          ? "Remove from Liked songs"
          : "Save to Liked songs",
      );
    });
    toast(
      was
        ? "Removed from your Spotify Liked songs."
        : "Saved to your Spotify Liked songs.",
    );
    if (page === "collection" && collection?.kind === "liked")
      renderCollection();
  }
  function paintHearts() {
    for (const id of ["bar-like", "hero-like", "full-like"]) {
      $(id).classList.toggle("liked", !!p.track && liked.has(p.track.uri));
      $(id).disabled = !connected || !p.track;
      $(id).setAttribute(
        "aria-label",
        p.track && liked.has(p.track.uri)
          ? "Remove from Liked songs"
          : "Save to Liked songs",
      );
    }
  }
  function row(t, index, onPlay) {
    const el = node("div", "track-row");
    el.dataset.uri = t.uri;
    if (t.uri === p.track?.uri) el.classList.add("current");
    const b = node("button", "row-play");
    b.type = "button";
    b.setAttribute("aria-label", "Play " + t.name);
    if (index !== null) b.append(node("span", "row-index", String(index + 1)));
    const cover = node("span", "artwork");
    art(cover, t.image);
    const copy = node("span", "track-copy");
    copy.append(node("strong", "", t.name), node("small", "", t.artist));
    b.append(cover, copy);
    b.onclick = run(async () => {
      await onPlay();
      await poll(true);
    });
    const heart = button("", () => toggleLike(t), "circle heart", "heart");
    heart.dataset.likeUri = t.uri;
    heart.classList.toggle("liked", liked.has(t.uri));
    heart.setAttribute(
      "aria-label",
      liked.has(t.uri) ? "Remove from Liked songs" : "Save to Liked songs",
    );
    const more = button("", () => trackOptions(t), "circle", "more");
    more.setAttribute("aria-label", "Options for " + t.name);
    el.append(b, node("span", "row-time", C.time(t.duration)), heart, more);
    return el;
  }
  function rows(el, tracks, onPlay) {
    const fragment = document.createDocumentFragment();
    tracks.forEach((t, i) => fragment.append(row(t, i, () => onPlay(t, i))));
    el.replaceChildren(fragment);
    if (!tracks.length) empty(el, "No songs to show yet.");
  }
  async function loadHome() {
    if (!connected) return;
    if (refreshPromise) return refreshPromise;
    const account = epoch;
    refreshPromise = (async () => {
      await Promise.allSettled(
        [
          C.allPages((offset) => request("playlists", { offset }), {
            cancelled: () => account !== epoch,
          }).then((result) => {
            if (result.cancelled) return;
            playlists = result.items;
            paintCards($("home-playlists"), playlists.slice(0, 6), "playlist");
            const f = document.createDocumentFragment();
            playlists
              .slice(0, 12)
              .forEach((item) =>
                f.append(
                  button(
                    item.name,
                    () => openCollection("playlist", item),
                    "side-playlist",
                  ),
                ),
              );
            $("sidebar-playlists").replaceChildren(f);
            paintProfile();
          }),
          request("recent").then((data) => {
            if (account !== epoch) return;
            recent = (data?.items || []).map(C.track).filter(Boolean);
            rows($("home-recent"), recent.slice(0, 8), (t) => playTrack(t));
          }),
        ].map((promise) =>
          promise.catch((error) => {
            if (account === epoch) {
              $("offline-banner").hidden = false;
              $("offline-banner").textContent =
                error.message || "Could not refresh Spotify. Try Refresh.";
            }
            throw error;
          }),
        ),
      );
    })();
    const active = refreshPromise;
    try {
      await active;
    } finally {
      if (refreshPromise === active) refreshPromise = null;
    }
  }
  async function playTrack(t) {
    await request("playTrack", { uri: t.uri });
  }
  async function loadLibrary() {
    if (!connected) {
      empty(
        $("library-results"),
        "Connect Spotify in Settings to see your library.",
      );
      return;
    }
    const token = ++collectionVersion;
    empty($("library-results"), "Loading your library…");
    try {
      if (libraryKind === "liked") {
        await openCollection("liked", { name: "Liked songs" });
        return;
      }
      if (libraryKind === "playlists" && playlists.length) {
        paintCards($("library-results"), playlists, "playlist");
        return;
      }
      const data = await C.allPages(
        (offset) => request(libraryKind, { offset }),
        { cancelled: () => token !== collectionVersion || page !== "library" },
      );
      if (data.cancelled) return;
      const items =
        libraryKind === "albums"
          ? data.items.map((x) => x.album).filter(Boolean)
          : data.items;
      paintCards(
        $("library-results"),
        items,
        libraryKind === "albums" ? "album" : "playlist",
      );
    } catch (e) {
      if (token === collectionVersion)
        empty(
          $("library-results"),
          e.message || "Could not load your library.",
        );
    }
  }
  async function openArtist(artist) {
    const account = epoch,
      version = queryVersion;
    const data = await C.allPages(
      (offset) => request("artistAlbums", { id: artist.id, offset }),
      { cancelled: () => account !== epoch || version !== queryVersion },
    );
    if (data.cancelled) return;
    navigate("library");
    collectionVersion++;
    $("page-title").textContent = artist.name;
    paintCards($("library-results"), data.items, "album");
  }
  async function openCollection(kind, item) {
    navigate("collection");
    const token = ++collectionVersion;
    collection = { kind, item, tracks: [], offset: 0, next: true };
    $("collection-title").textContent = item.name || "Liked songs";
    $("collection-description").textContent =
      kind === "liked"
        ? "All the songs you’ve saved to Spotify."
        : item.owner?.display_name ||
          (item.artists || []).map((x) => x.name).join(", ");
    $("collection-count").textContent = "";
    $("collection-kind").textContent = kind.toUpperCase();
    $("collection-filter").value = "";
    art($("collection-art"), C.art(item));
    if (kind === "liked") icon($("collection-art"), "heart");
    $("collection-play").disabled = true;
    $("collection-results").replaceChildren();
    $("collection-retry").hidden = true;
    await appendCollection(token);
  }
  async function appendCollection(token = collectionVersion) {
    const c = collection;
    if (!c) return;
    $("collection-retry").hidden = true;
    try {
      while (c.next) {
        if (token !== collectionVersion || page !== "collection") return;
        $("collection-status").textContent = c.tracks.length
          ? "Loading the rest of your collection… " +
            c.tracks.length +
            " songs ready."
          : "Loading your songs…";
        const action =
          c.kind === "liked"
            ? "liked"
            : c.kind === "album"
              ? "albumTracks"
              : "playlistItems";
        const data = await request(action, { id: c.item.id, offset: c.offset });
        if (token !== collectionVersion || page !== "collection") return;
        const raw = data?.items || [],
          tracks = raw
            .map((entry, index) => {
              const t = C.track(entry);
              if (t) t.collectionPosition = c.offset + index;
              if (t && c.kind === "album") {
                t.image = C.art(c.item);
                t.album = c.item;
              }
              return t;
            })
            .filter(Boolean);
        if (c.kind === "liked") tracks.forEach((t) => liked.add(t.uri));
        c.tracks.push(...tracks);
        c.offset += raw.length;
        c.next = !!data?.next && raw.length > 0 && c.offset <= 100000;
        renderCollection();
      }
      if (token === collectionVersion) {
        $("collection-status").textContent = c.tracks.length
          ? "All available songs loaded."
          : "No available songs were returned by Spotify. Some developer-mode playlists expose metadata only.";
        $("collection-play").disabled = !c.tracks.length;
      }
    } catch (error) {
      if (token !== collectionVersion) return;
      $("collection-status").textContent =
        error.message || "Could not load the rest of this collection.";
      $("collection-retry").hidden = false;
    }
  }
  function renderCollection() {
    if (!collection) return;
    const q = $("collection-filter").value.toLocaleLowerCase();
    const tracks = collection.tracks.filter(
      (t) =>
        (collection.kind !== "liked" || liked.has(t.uri)) &&
        (!q || (t.name + " " + t.artist).toLocaleLowerCase().includes(q)),
    );
    rows($("collection-results"), tracks, async (t) => {
      const index = t.collectionPosition ?? collection.tracks.indexOf(t);
      if (collection.kind === "liked") await playTrack(t);
      else
        await request("playContext", {
          context:
            collection.item.uri ||
            "spotify:" + collection.kind + ":" + collection.item.id,
          position: index,
        });
    });
    $("collection-count").textContent = collection.tracks.length + " songs";
    $("collection-play").disabled = !collection.tracks.length;
    paintHearts();
  }
  async function search() {
    const q = $("query").value.trim();
    if (!q) return;
    if (!connected) throw new Error("Connect Spotify in Settings to search.");
    const token = ++queryVersion;
    empty($("search-results"), "Searching Spotify…");
    try {
      const data = await request("search", { query: q, type: searchType });
      if (token !== queryVersion || page !== "search") return;
      const items = data?.[searchType + "s"]?.items || [];
      if (searchType === "track") {
        rows($("search-results"), items.map(C.track).filter(Boolean), (t) =>
          playTrack(t),
        );
      } else {
        const wrap = node("div", "card-grid");
        paintCards(wrap, items, searchType);
        $("search-results").replaceChildren(wrap);
      }
      if (!items.length)
        empty($("search-results"), "No matches. Try another title or artist.");
    } catch (error) {
      if (token === queryVersion)
        empty($("search-results"), error.message || "Search is unavailable.");
    }
  }
  function trackOptions(t) {
    const list = node("div", "sheet-actions");
    list.append(
      button(
        "Play now",
        async () => {
          await playTrack(t);
          closeSheet();
          await poll(true);
        },
        "",
        "play",
      ),
      button(
        liked.has(t.uri) ? "Remove from Liked songs" : "Save to Liked songs",
        async () => {
          await toggleLike(t);
          closeSheet();
        },
        "",
        "heart",
      ),
      button(
        "Add to queue",
        async () => {
          await request("enqueue", { uri: t.uri });
          closeSheet();
          toast("Added to your Spotify queue.");
        },
        "",
        "queue",
      ),
      button("Add to playlist", () => choosePlaylist(t), "", "plus"),
    );
    sheet(t.name, list);
  }
  async function choosePlaylist(t) {
    if (!t) throw new Error("Start a song first.");
    const list = node("div", "sheet-actions");
    sheet("Add to playlist", list);
    const result = await C.allPages((offset) =>
      request("playlists", { offset }),
    );
    const owned = result.items.filter(
      (x) => x.owner?.id === profile?.id || x.collaborative,
    );
    if (!owned.length) {
      empty(list, "Create a playlist first, then add your song.");
      return;
    }
    owned.forEach((item) =>
      list.append(
        button(
          item.name,
          async () => {
            await request("addItem", { id: item.id, uri: t.uri });
            closeSheet();
            toast("Saved to " + item.name + " on Spotify.");
          },
          "",
          "plus",
        ),
      ),
    );
  }
  function createPlaylist() {
    if (!connected) {
      navigate("settings");
      return;
    }
    const form = node("form", "dialog-form");
    const nameLabel = node("label", "", "Name");
    const name = node("input");
    name.required = true;
    name.maxLength = 100;
    name.placeholder = "Evening drive";
    nameLabel.append(name);
    const descLabel = node("label", "", "Description");
    const description = node("textarea");
    description.maxLength = 300;
    description.rows = 3;
    description.placeholder = "Songs for the way home.";
    descLabel.append(description);
    const publicLabel = node("label");
    const pub = node("input");
    pub.type = "checkbox";
    publicLabel.append(pub, document.createTextNode(" Public playlist"));
    const submit = node("button", "primary", "Create on Spotify");
    submit.type = "submit";
    form.append(nameLabel, descLabel, publicLabel, submit);
    form.onsubmit = run(async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      submit.disabled = true;
      try {
        const playlist = await request("createPlaylist", {
          name: name.value.trim(),
          description: description.value.trim(),
          public: pub.checked,
        });
        closeSheet();
        playlists.unshift(playlist);
        await openCollection("playlist", playlist);
        toast("Playlist created on Spotify.");
      } finally {
        submit.disabled = false;
      }
    });
    sheet("New playlist", form);
    name.focus();
  }
  async function devices() {
    const content = node("div", "sheet-actions");
    sheet("Listen on", content);
    empty(content, "Finding your Spotify devices…");
    const data = await request("devices");
    content.replaceChildren();
    for (const d of data?.devices || []) {
      const b = button(
        "",
        async () => {
          await request("transfer", { device: d.id });
          closeSheet();
          setTimeout(() => poll(true), 700);
          toast("Spotify device selected.");
        },
        "",
        d.type === "Computer" ? "grid" : "speaker",
      );
      const label = node("span", "", d.name);
      label.append(
        node(
          "small",
          "",
          d.is_active ? "Playing here" : d.type || "Spotify device",
        ),
      );
      b.append(label);
      b.disabled = d.is_restricted || !d.id;
      content.append(b);
    }
    if (!content.children.length)
      empty(
        content,
        "No devices available. Open Spotify on your PC and start a song.",
      );
    content.append(
      button(
        "Open Spotify",
        () => invoke("open_spotify"),
        "secondary",
        "music",
      ),
    );
  }
  async function queue() {
    if ($("now-panel").hidden) {
      $("now-panel").hidden = false;
    }
    empty($("queue-list"), "Loading the queue…");
    try {
      const data = await request("queue");
      const current = C.track(data?.currently_playing);
      $("queue-current").replaceChildren();
      if (current)
        $("queue-current").append(row(current, null, () => request("toggle")));
      rows(
        $("queue-list"),
        (data?.queue || []).slice(0, 30).map(C.track).filter(Boolean),
        (t) => playTrack(t),
      );
    } catch (e) {
      empty($("queue-list"), e.message || "Queue unavailable.");
    }
  }
  function renderSleep() {
    const remaining = Math.max(0, (timer.deadline || 0) - Date.now());
    $("sleep-dot").hidden = !remaining;
    $("mini-sleep").textContent = remaining ? C.time(remaining) : "";
    if ($("sleep-detail"))
      $("sleep-detail").textContent = remaining
        ? "Pausing Spotify in " + C.time(remaining)
        : timer.message || "Music will pause when the timer ends.";
  }
  function sleepSheet() {
    const content = node("div");
    const status = node("div", "sleep-status");
    status.id = "sleep-detail";
    content.append(status);
    const presets = node("div", "sleep-presets");
    [5, 15, 30, 45, 60, 90].forEach((minutes) =>
      presets.append(button(minutes + " min", () => setSleep(minutes), "")),
    );
    content.append(presets);
    const form = node("form", "timer-custom");
    const label = node("label", "", "Custom minutes");
    const input = node("input");
    input.type = "number";
    input.min = "1";
    input.max = "720";
    input.required = true;
    input.value = "20";
    input.setAttribute("aria-label", "Sleep timer minutes");
    const submit = node("button", "primary", "Set timer");
    submit.type = "submit";
    form.append(label, input, submit);
    form.onsubmit = run(async (event) => {
      event.preventDefault();
      if (form.reportValidity()) await setSleep(Number(input.value));
    });
    content.append(
      form,
      node(
        "p",
        "footnote",
        "Keep GLASS running, even in the tray. The PC must be awake and online. The timer only pauses the Spotify device selected when you start it.",
      ),
    );
    content.append(
      button("Cancel sleep timer", () => setSleep(null), "text-button danger"),
    );
    sheet("Let the music drift off.", content);
    renderSleep();
  }
  async function setSleep(minutes) {
    timer = await invoke("sleep_timer", { minutes });
    renderSleep();
    toast(
      minutes === null
        ? "Sleep timer cancelled."
        : "Spotify will pause in " + minutes + " minutes.",
    );
  }
  function paintPlayer(data) {
    p = C.player(data);
    observed = performance.now();
    const title = p.track?.name || "Your next favourite awaits.",
      artist = p.track?.artist || "Start a song in Spotify to listen here.";
    for (const id of ["bar-title", "hero-title", "full-title", "mini-title"])
      $(id).textContent = title;
    for (const id of [
      "bar-artist",
      "hero-artist",
      "full-artist",
      "mini-artist",
    ])
      $(id).textContent = artist;
    for (const id of ["bar-art", "hero-art", "full-art", "mini-track"]) {
      if ($(id).dataset.uri !== (p.track?.uri || "")) {
        art($(id), p.track?.image);
        $(id).dataset.uri = p.track?.uri || "";
      }
    }
    for (const id of ["toggle", "full-toggle", "mini-toggle"]) {
      icon($(id), p.playing ? "pause" : "play");
      $(id).setAttribute("aria-label", p.playing ? "Pause" : "Play");
      $(id).disabled = !connected;
    }
    icon($("hero-toggle").querySelector("span"), p.playing ? "pause" : "play");
    $("hero-toggle").querySelector("span:last-child").textContent = p.playing
      ? "Pause"
      : "Play";
    $("shuffle").classList.toggle("active", p.shuffle);
    $("shuffle").setAttribute("aria-pressed", String(p.shuffle));
    $("repeat").classList.toggle("active", p.repeat !== "off");
    $("repeat").title = "Repeat: " + p.repeat;
    $("repeat").setAttribute("aria-label", "Repeat: " + p.repeat);
    $("seek").disabled = !p.duration;
    $("volume").disabled = !p.device?.supports_volume;
    if (document.activeElement !== $("volume"))
      $("volume").value = p.device?.volume_percent ?? 50;
    paintHearts();
    paintProgress();
    if (p.track && p.track.uri !== lastLike) {
      lastLike = p.track.uri;
      const uri = p.track.uri;
      request("contains", { uri })
        .then((value) => {
          if (p.track?.uri !== uri) return;
          if (value?.[0]) liked.add(uri);
          else liked.delete(uri);
          paintHearts();
        })
        .catch(() => {});
    }
  }
  function paintProgress() {
    const position = C.progress(p, performance.now() - observed),
      fraction = p.duration ? position / p.duration : 0;
    for (const id of ["position", "full-position"])
      $(id).textContent = C.time(position);
    for (const id of ["duration", "full-duration"])
      $(id).textContent = C.time(p.duration);
    if (document.activeElement !== $("seek"))
      $("seek").value = Math.round(fraction * 1000);
    $("full-progress").value = Math.round(fraction * 1000);
    $("mini-progress-fill").style.width = 100 * fraction + "%";
    renderSleep();
  }
  async function poll(force = false) {
    clearTimeout(pollTimer);
    if (polling) {
      pollTimer = setTimeout(() => poll(), 1500);
      return;
    }
    if (
      !connected ||
      Date.now() < blockedUntil ||
      (!force && document.hidden)
    ) {
      pollTimer = setTimeout(
        () => poll(),
        Math.max(5000, blockedUntil - Date.now(), document.hidden ? 30000 : 0),
      );
      return;
    }
    polling = true;
    const account = epoch;
    try {
      const data = await request("current");
      if (account === epoch) {
        paintPlayer(data);
        $("offline-banner").hidden = true;
      }
    } catch (e) {
      if (e.retryAfter) blockedUntil = Date.now() + Number(e.retryAfter) * 1000;
      if (e.code === "sign_in") {
        clearAccount();
      }
      if (force) toast(e);
      else if (!mini) {
        $("offline-banner").hidden = false;
        $("offline-banner").textContent =
          e.message || "Spotify is unavailable. Reconnecting…";
      }
    } finally {
      polling = false;
      pollTimer = setTimeout(
        () => poll(),
        Math.max(p.playing ? 5000 : 15000, blockedUntil - Date.now()),
      );
    }
  }
  async function afterConnect() {
    if (mini) {
      paintConnection();
      await poll(true);
      return;
    }
    const account = epoch;
    try {
      profile = await request("profile");
      if (account !== epoch) return;
      profile.display_name = profile.display_name || "Music lover";
      paintConnection();
      navigate(page === "settings" ? "home" : page);
      await Promise.all([poll(true), loadHome()]);
    } catch (e) {
      toast(e);
    }
  }
  function fullPlayer() {
    if (mini) {
      invoke("open_main").catch(toast);
      return;
    }
    if (!$("full-player").open) $("full-player").showModal();
  }
  icons();
  document.body.classList.toggle("mini-mode", mini);
  $("desktop-shell").hidden = mini;
  $("mini-shell").hidden = !mini;
  $("preview-label").hidden = !demo;
  for (const b of document.querySelectorAll("nav [data-page]"))
    b.onclick = () => navigate(b.dataset.page);
  for (const id of ["open-settings", "profile-settings", "home-connect"])
    $(id).onclick = () => navigate("settings");
  $("open-profile").onclick = () => navigate("profile");
  $("home-library").onclick = () => navigate("library");
  $("collection-back").onclick = () => navigate("library");
  $("sidebar-liked").onclick = run(() =>
    connected
      ? openCollection("liked", { name: "Liked songs" })
      : navigate("settings"),
  );
  for (const id of ["sidebar-create", "new-playlist"])
    $(id).onclick = createPlaylist;
  $("search-form").onsubmit = run(async (e) => {
    e.preventDefault();
    await search();
  });
  for (const b of document.querySelectorAll("#search-filters button"))
    b.onclick = run(async () => {
      searchType = b.dataset.type;
      document
        .querySelectorAll("#search-filters button")
        .forEach((x) => x.classList.toggle("active", x === b));
      if ($("query").value.trim()) await search();
    });
  for (const b of document.querySelectorAll("#library-filters button"))
    b.onclick = () => {
      libraryKind = b.dataset.kind;
      document
        .querySelectorAll("#library-filters button")
        .forEach((x) => x.classList.toggle("active", x === b));
      loadLibrary();
    };
  $("collection-filter").oninput = renderCollection;
  $("collection-retry").onclick = run(() => appendCollection());
  $("collection-play").onclick = run(async () => {
    if (!collection?.tracks.length) return;
    if (collection.kind === "liked") await playTrack(collection.tracks[0]);
    else
      await request("playContext", {
        context:
          collection.item.uri ||
          "spotify:" + collection.kind + ":" + collection.item.id,
      });
    await poll(true);
  });
  for (const [ids, action] of [
    [["toggle", "hero-toggle", "full-toggle", "mini-toggle"], "toggle"],
    [["previous", "full-previous", "mini-previous"], "previous"],
    [["next", "full-next", "mini-next"], "next"],
  ])
    for (const id of ids)
      $(id).onclick = run(async () => {
        if (!connected) {
          if (mini) await invoke("open_main");
          else navigate("settings");
          return;
        }
        $(id).disabled = true;
        try {
          await request(action);
          setTimeout(() => poll(true), 500);
        } finally {
          $(id).disabled = false;
        }
      });
  for (const id of ["bar-like", "hero-like", "full-like"])
    $(id).onclick = run(() => toggleLike(p.track));
  $("shuffle").onclick = run(async () => {
    await request("shuffle", { enabled: !p.shuffle });
    await poll(true);
  });
  $("repeat").onclick = run(async () => {
    const next = { off: "context", context: "track", track: "off" };
    await request("repeat", { mode: next[p.repeat] || "off" });
    await poll(true);
  });
  $("seek").onchange = run(async () => {
    await request("seek", {
      position: Math.round((Number($("seek").value) / 1000) * p.duration),
    });
    await poll(true);
  });
  $("volume").onchange = run(() =>
    request("volume", { volume: Number($("volume").value) }),
  );
  for (const id of ["devices", "full-devices"]) $(id).onclick = run(devices);
  for (const id of ["sleep", "full-sleep"]) $(id).onclick = sleepSheet;
  for (const id of ["bar-track", "hero-player"]) $(id).onclick = fullPlayer;
  $("full-close").onclick = () => $("full-player").close();
  $("full-add").onclick = run(() => choosePlaylist(p.track));
  $("sheet-close").onclick = closeSheet;
  $("open-queue").onclick = run(queue);
  $("refresh-queue").onclick = run(queue);
  $("close-panel").onclick = () => ($("now-panel").hidden = true);
  $("refresh-home").onclick = run(loadHome);
  $("hue").oninput = () => {
    prefs.hue = Number($("hue").value);
    document.documentElement.style.setProperty("--hue", prefs.hue);
  };
  $("hue").onchange = run(savePrefs);
  for (const [id, key] of [
    ["reduce-effects", "reduceEffects"],
    ["always-on-top", "alwaysOnTop"],
    ["close-to-tray", "closeToTray"],
  ])
    $(id).onchange = run(async () => {
      prefs[key] = $(id).checked;
      await savePrefs();
    });
  $("connection-form").onsubmit = run(async (event) => {
    event.preventDefault();
    const id = $("client-id").value.trim();
    if (!/^[0-9a-fA-F]{32}$/.test(id))
      throw new Error(
        "Paste the 32-character Client ID from your Spotify Dashboard.",
      );
    clearAccount();
    $("sign-in").disabled = true;
    $("sign-in-status").textContent =
      "Finish sign-in in your browser. This can take up to three minutes.";
    try {
      const result = await invoke("sign_in", { clientId: id });
      prefs.clientId = id;
      if (!connected && result.connected) {
        connected = true;
        epoch++;
        lastLike = "";
        await afterConnect();
      }
      $("sign-in-status").textContent = "Connected to Spotify.";
    } catch (e) {
      $("sign-in-status").textContent = e.message || "Spotify sign-in failed.";
      throw e;
    } finally {
      $("sign-in").disabled = false;
    }
  });
  $("disconnect").onclick = run(async () => {
    await invoke("disconnect");
    clearAccount();
    $("full-player").close();
    closeSheet();
    toast("Spotify disconnected from GLASS.");
  });
  $("copy-callback").onclick = run(async () => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText($("callback-uri").textContent);
      toast("Windows callback copied.");
    } else {
      const selection = window.getSelection(),
        range = document.createRange();
      range.selectNodeContents($("callback-uri"));
      selection.removeAllRanges();
      selection.addRange(range);
      toast("Callback selected. Press Ctrl+C to copy.");
    }
  });
  for (const id of ["window-mini", "top-mini", "settings-mini"])
    $(id).onclick = run(() => invoke("open_mini"));
  for (const id of ["mini-expand", "mini-track"])
    $(id).onclick = run(() => invoke("open_main"));
  const nativeWindow = () => window.__TAURI__?.window.getCurrentWindow();
  $("window-minimize").onclick = run(() => nativeWindow()?.minimize());
  $("window-maximize").onclick = run(() => nativeWindow()?.toggleMaximize());
  $("window-close").onclick = run(() => nativeWindow()?.close());
  $("mini-close").onclick = run(() => nativeWindow()?.close());
  document.addEventListener("keydown", (event) => {
    if (
      event.target.matches("input,textarea") ||
      event.target.isContentEditable
    )
      return;
    if (event.code === "Space" && !$("sheet").open) {
      event.preventDefault();
      $("toggle").click();
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "k" && !mini) {
      event.preventDefault();
      navigate("search");
      $("query").focus();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) poll(true);
  });
  window.addEventListener("focus", () => poll(true));
  setInterval(() => {
    if (!document.hidden) paintProgress();
  }, 1000);
  if (window.__TAURI__) {
    const listen = window.__TAURI__.event.listen;
    listen("player-refresh", () => poll(true));
    listen("preferences-changed", (event) => paintPrefs(event.payload));
    listen("sleep-changed", (event) => {
      timer = event.payload;
      renderSleep();
      if (timer.message) toast(timer.message);
    });
    listen("app-error", (event) => toast(event.payload));
    listen("account-changed", async (event) => {
      if (connected === event.payload) return;
      connected = !!event.payload;
      epoch++;
      if (connected) await afterConnect();
      else {
        clearAccount();
      }
    });
  }
  (async () => {
    try {
      const data = await invoke("bootstrap");
      paintPrefs(data.preferences);
      timer = data.sleep || { deadline: 0 };
      connected = !!data.connected;
      $("callback-uri").textContent =
        data.redirect || "http://127.0.0.1:43821/callback";
      paintConnection();
      if (data.warning) toast(data.warning);
      if (connected) await afterConnect();
      else paintPlayer(null);
    } catch (e) {
      paintPrefs(prefs);
      paintConnection();
      paintPlayer(null);
      toast(e);
    } finally {
      window.GLASS_READY = true;
    }
  })();
})();
