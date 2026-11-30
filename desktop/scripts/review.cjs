const { chromium } = require("playwright"),
  http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
(async () => {
  const root = path.resolve("src"),
    output = path.resolve("review");
  fs.mkdirSync(output, { recursive: true });
  const server = http.createServer((req, res) => {
    const file = new URL(req.url, "http://localhost").pathname;
    const name = file === "/" ? "index.html" : file.slice(1);
    if (!/^[\w.-]+$/.test(name) || !fs.existsSync(path.join(root, name))) {
      res.writeHead(404).end();
      return;
    }
    res.setHeader(
      "Content-Type",
      name.endsWith(".js")
        ? "text/javascript"
        : name.endsWith(".css")
          ? "text/css"
          : "text/html",
    );
    res.end(fs.readFileSync(path.join(root, name)));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : {}),
  });
  const page = await browser.newPage({
    viewport: { width: 1120, height: 740 },
    deviceScaleFactor: 1,
  });
  const errors = [],
    checks = [];
  page.on("pageerror", (e) => errors.push(e.message));
  async function shot(name) {
    await page.screenshot({ path: path.join(output, name + ".png") });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth > innerWidth ||
        document.documentElement.scrollHeight > innerHeight,
    );
    assert.equal(overflow, false, name + " root overflow");
    const rows = await page
      .locator(".page:not([hidden]) .track-row")
      .evaluateAll((rows) =>
        rows.map((r) => r.scrollWidth > r.clientWidth + 1),
      );
    assert(
      rows.every((x) => !x),
      name + " row clipping",
    );
    if (!name.includes("mini")) {
      const fit = await page.evaluate(() => {
        const sidebar = document.querySelector(".sidebar").getBoundingClientRect();
        const profile = document.querySelector(".side-profile").getBoundingClientRect();
        const bar = document.querySelector(".player-bar").getBoundingClientRect();
        return profile.bottom <= sidebar.bottom + 1 && profile.bottom <= bar.top + 1;
      });
      assert(fit, name + " account must stay above the player bar");
    }
    checks.push(name);
  }
  try {
    await page.goto("http://127.0.0.1:" + server.address().port + "/?demo=1");
    await page.waitForFunction(() => window.GLASS_READY);
    await shot("01-home");
    await page.click("nav [data-page=search]");
    await page.fill("#query", "Aster");
    await page.click("#search-form button");
    await page.locator("#search-results .track-row").first().waitFor();
    await shot("02-search");
    await page.click("nav [data-page=library]");
    await page.locator("#library-results .music-card").first().waitFor();
    await shot("03-library");
    await page.locator("#library-results .music-card").first().click();
    await page.waitForFunction(
      () =>
        document.querySelector("#collection-status").textContent ===
        "All available songs loaded.",
    );
    await shot("04-playlist");
    await page.click("#bar-track");
    await shot("05-player");
    await page.click("#full-close");
    await page.click("#open-queue");
    await page.locator("#queue-list .track-row").first().waitFor();
    await shot("06-queue");
    await page.click("#close-panel");
    await page.click("#open-settings");
    await shot("07-settings");
    await page.locator("#hue").evaluate((el) => {
      el.value = "290";
      el.dispatchEvent(new Event("input"));
      el.dispatchEvent(new Event("change"));
    });
    await shot("08-accent");
    await page.click("#sleep");
    await page.locator(".sleep-presets button").nth(1).click();
    await page.waitForFunction(() =>
      document.querySelector("#sleep-detail").textContent.includes("Pausing"),
    );
    await shot("09-sleep-timer");
    await page.click("#sheet-close");
    await page.click("#open-profile");
    await shot("10-profile");
    await page.setViewportSize({ width: 800, height: 600 });
    await page.click("nav [data-page=home]");
    await shot("11-small-window");
    await page.setViewportSize({width:780,height:590});
    await shot("16-minimum-window");
    await page.setViewportSize({ width: 1366, height: 768 });
    await shot("12-wide-window");
    await page.goto(
      "http://127.0.0.1:" + server.address().port + "/?demo=1&mini=1",
    );
    await page.setViewportSize({ width: 440, height: 112 });
    await page.waitForFunction(() => window.GLASS_READY);
    await shot("13-mini");
    await page.setViewportSize({ width: 320, height: 100 });
    await shot("14-mini-small");
    await page.setViewportSize({ width: 680, height: 180 });
    await shot("15-mini-wide");
    assert.deepEqual(errors, []);
    fs.writeFileSync(
      path.join(output, "checks.json"),
      JSON.stringify({ views: checks, errors, liveSpotify: false }, null, 2),
    );
    console.log(checks.length + " desktop layouts passed.");
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
