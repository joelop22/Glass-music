(function (root) {
  "use strict";
  const id = /^[a-zA-Z0-9]{22}$/;
  function time(ms) {
    const s = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }
  function image(url) {
    if (typeof url !== "string") return "";
    if (
      /^data:image\/svg\+xml;base64,[a-zA-Z0-9+/=]+$/.test(url) &&
      url.length < 50000
    )
      return url;
    try {
      const u = new URL(url);
      return u.protocol === "https:" &&
        /(^|\.)(scdn\.co|spotifycdn\.com)$/.test(u.hostname)
        ? u.href
        : "";
    } catch {
      return "";
    }
  }
  function art(item) {
    const list = item?.images || item?.album?.images || [];
    return image(list[1]?.url || list[0]?.url || "");
  }
  function track(entry) {
    const t = entry?.item || entry?.track || entry;
    if (!t || !id.test(t.id || "") || t.type === "episode" || t.is_local)
      return null;
    return {
      ...t,
      name: t.name || "Untitled song",
      artist:
        (t.artists || []).map((x) => x.name).join(", ") || "Unknown artist",
      image: art(t),
      duration: Number(t.duration_ms) || 0,
      uri: t.uri || "spotify:track:" + t.id,
    };
  }
  function player(data) {
    const t = track(data?.item);
    return {
      track: t,
      playing: !!data?.is_playing,
      position: Math.max(0, Number(data?.progress_ms) || 0),
      duration: t?.duration || 0,
      device: data?.device || null,
      shuffle: !!data?.shuffle_state,
      repeat: data?.repeat_state || "off",
    };
  }
  function greeting(hour) {
    return hour < 12
      ? "Good morning"
      : hour < 17
        ? "Good afternoon"
        : "Good evening";
  }
  function progress(p, elapsed) {
    return Math.min(
      p.duration,
      Math.max(0, p.position + (p.playing ? Math.max(0, elapsed) : 0)),
    );
  }
  async function allPages(
    load,
    { cancelled = () => false, onPage = () => {} } = {},
  ) {
    let offset = 0,
      items = [];
    for (let n = 0; n < 2001; n++) {
      if (cancelled()) return { items, cancelled: true };
      const page = await load(offset);
      if (cancelled()) return { items, cancelled: true };
      const batch = Array.isArray(page?.items) ? page.items : [];
      items.push(...batch);
      onPage(items, page);
      if (!page?.next || batch.length === 0) return { items, cancelled: false };
      const next = Number(page.offset ?? offset) + batch.length;
      if (next <= offset)
        throw new Error(
          "Spotify repeated a collection page. Retry this collection.",
        );
      offset = next;
    }
    throw new Error("This collection is too large to load in one session.");
  }
  const core = {
    time,
    image,
    art,
    track,
    player,
    greeting,
    progress,
    allPages,
  };
  root.GlassCore = core;
  if (typeof module !== "undefined") module.exports = core;
})(typeof window !== "undefined" ? window : globalThis);
