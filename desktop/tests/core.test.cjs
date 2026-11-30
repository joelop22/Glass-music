const test = require("node:test"),
  assert = require("node:assert/strict"),
  C = require("../src/core.js");
test("Untrusted artwork cannot inject URLs or scripts", () => {
  for (const u of [
    "javascript:alert(1)",
    "http://i.scdn.co/x",
    "https://i.scdn.co.evil.test/x",
    "https://example.com/x",
  ])
    assert.equal(C.image(u), "");
  assert.equal(
    C.image("https://i.scdn.co/image/a"),
    "https://i.scdn.co/image/a",
  );
});
test("Track entries support current item and legacy track envelopes", () => {
  const t = {
    id: "a".repeat(22),
    name: "Song",
    artists: [{ name: "Artist" }],
    duration_ms: 200000,
    album: { images: [{ url: "https://i.scdn.co/x" }] },
  };
  assert.equal(C.track({ item: t }).name, "Song");
  assert.equal(C.track({ track: t }).artist, "Artist");
  assert.equal(C.track({ item: { ...t, is_local: true } }), null);
  assert.equal(C.track({ item: { ...t, type: "episode" } }), null);
});
test("Player progress is bounded and paused state does not tick", () => {
  assert.equal(
    C.progress({ duration: 100, position: 90, playing: true }, 50),
    100,
  );
  assert.equal(
    C.progress({ duration: 100, position: 90, playing: false }, 50),
    90,
  );
  assert.equal(C.time(-10), "0:00");
  assert.equal(C.time(258000), "4:18");
});
test("Collections load every page without manual Load more", async () => {
  const seen = [];
  const result = await C.allPages(async (offset) => {
    seen.push(offset);
    return offset === 0
      ? { items: [1, 2], next: "untrusted URL is never fetched", offset: 0 }
      : { items: [3], next: null, offset: 2 };
  });
  assert.deepEqual(seen, [0, 2]);
  assert.deepEqual(result.items, [1, 2, 3]);
});
test("Changing route/account cancels a stale collection response", async () => {
  let cancelled = false;
  const r = await C.allPages(
    async () => {
      cancelled = true;
      return { items: ["private"], next: null };
    },
    { cancelled: () => cancelled },
  );
  assert.equal(r.cancelled, true);
  assert.deepEqual(r.items, []);
});
