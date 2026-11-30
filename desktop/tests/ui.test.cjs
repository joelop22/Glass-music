const test = require("node:test"),
  assert = require("node:assert/strict"),
  { JSDOM } = require("jsdom"),
  fs = require("node:fs"),
  path = require("node:path");
async function app({ mini = false, multi = false } = {}) {
  const html = fs
    .readFileSync(path.resolve(__dirname, "../src/index.html"), "utf8")
    .replace(/<script[^>]+><\/script>/g, "");
  const dom = new JSDOM(html, {
    url: "https://glass.test/?demo=1" + (mini ? "&mini=1" : ""),
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  const w = dom.window;
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  for (const name of ["icons.js", "core.js", "demo.js"])
    w.eval(fs.readFileSync(path.resolve(__dirname, "../src", name), "utf8"));
  const original = w.GlassDemo.invoke,
    calls = [];
  w.GlassDemo.invoke = async (command, args) => {
    calls.push({ command, args });
    if (multi && command === "spotify" && args.action === "playlistItems") {
      const t = {
        id: "a".repeat(22),
        type: "track",
        name: "Paged song",
        uri: "spotify:track:" + "a".repeat(22),
        artists: [{ name: "Aster" }],
        duration_ms: 1000,
      };
      if (multi === "filtered")
        return { items: [{ item: null }, { item: t }], offset: 0, next: null };
      return {
        items: [{ item: t }],
        offset: args.payload.offset,
        next: args.payload.offset === 0 ? "yes" : null,
      };
    }
    return original(command, args);
  };
  w.eval(fs.readFileSync(path.resolve(__dirname, "../src/app.js"), "utf8"));
  for (let i = 0; i < 40 && !w.GLASS_READY; i++)
    await new Promise((r) => setTimeout(r, 5));
  assert.equal(w.GLASS_READY, true);
  return {
    w,
    $: (id) => w.document.getElementById(id),
    calls,
    close: () => w.close(),
  };
}
const tick = () => new Promise((r) => setTimeout(r, 15));
test("Home loads account and collections, playback uses native bridge", async () => {
  const s = await app();
  try {
    assert.match(s.$("page-title").textContent, /Joel/);
    assert.equal(s.$("home-playlists").children.length, 6);
    s.$("toggle").click();
    await tick();
    assert(
      s.calls.some(
        (x) => x.command === "spotify" && x.args.action === "toggle",
      ),
    );
    s.$("bar-like").click();
    await tick();
    assert(
      s.calls.some(
        (x) => x.command === "spotify" && x.args.action === "unlike",
      ),
    );
  } finally {
    s.close();
  }
});
test("Playlist automatically loads all pages and filters the entire collection", async () => {
  const s = await app({ multi: true });
  try {
    s.$("home-playlists").firstElementChild.click();
    await tick();
    assert.equal(s.$("collection-results").children.length, 2);
    assert.equal(
      s.$("collection-status").textContent,
      "All available songs loaded.",
    );
    assert.deepEqual(
      s.calls
        .filter((x) => x.args?.action === "playlistItems")
        .map((x) => x.args.payload.offset),
      [0, 1],
    );
    s.$("collection-filter").value = "missing";
    s.$("collection-filter").dispatchEvent(new s.w.Event("input"));
    assert.match(s.$("collection-results").textContent, /No songs/);
  } finally {
    s.close();
  }
});
test("Mini-player skips catalogue loading and routes transport to Spotify", async () => {
  const s = await app({ mini: true });
  try {
    assert.equal(s.$("desktop-shell").hidden, true);
    assert.equal(s.$("mini-shell").hidden, false);
    assert(!s.calls.some((x) => x.args?.action === "playlists"));
    s.$("mini-next").click();
    await tick();
    assert(s.calls.some((x) => x.args?.action === "next"));
    s.$("mini-expand").click();
    await tick();
    assert(s.calls.some((x) => x.command === "open_main"));
  } finally {
    s.close();
  }
});
test("Hue and sleep timer save via native commands", async () => {
  const s = await app();
  try {
    s.$("hue").value = "280";
    s.$("hue").dispatchEvent(new s.w.Event("input"));
    s.$("hue").dispatchEvent(new s.w.Event("change"));
    await tick();
    assert(
      s.calls.some(
        (x) => x.command === "preferences" && x.args.prefs.hue === 280,
      ),
    );
    s.$("sleep").click();
    s.w.document.querySelector(".sleep-presets button:nth-child(2)").click();
    await tick();
    assert(
      s.calls.some((x) => x.command === "sleep_timer" && x.args.minutes === 15),
    );
    assert.match(s.$("sleep-detail").textContent, /Pausing Spotify/);
  } finally {
    s.close();
  }
});
test("New playlist persists to Spotify and account disconnect clears private lists", async () => {
  const s = await app();
  try {
    s.$("sidebar-create").click();
    const form = s.w.document.querySelector(".dialog-form");
    form.querySelector("input").value = "My new mix";
    form.dispatchEvent(new s.w.Event("submit", { cancelable: true }));
    await tick();
    assert(
      s.calls.some(
        (x) =>
          x.args?.action === "createPlaylist" &&
          x.args.payload.name === "My new mix",
      ),
    );
    s.$("disconnect").click();
    await tick();
    assert.equal(s.$("home-connected").hidden, true);
    assert.equal(s.$("sidebar-playlists").children.length, 0);
    assert.equal(s.$("queue-list").children.length, 0);
  } finally {
    s.close();
  }
});

test("Unavailable playlist entries preserve the actual Spotify play position", async () => {
  const s = await app({ multi: "filtered" });
  try {
    s.$("home-playlists").firstElementChild.click();
    await tick();
    s.$("collection-results").querySelector(".row-play").click();
    await tick();
    assert.equal(
      s.calls.find((x) => x.args?.action === "playContext").args.payload
        .position,
      1,
    );
  } finally {
    s.close();
  }
});
