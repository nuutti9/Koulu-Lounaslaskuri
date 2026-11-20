import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { chromium, webkit, devices } from "playwright";
import nextEnv from "@next/env";

// Run against `npm run start -- --port 3100`. Optional JPEG and HEIC
// fixtures allow regression checks with actual camera photos.
nextEnv.loadEnvConfig(process.cwd());
const baseURL = process.env.PHOTO_TEST_URL || "http://localhost:3100";
const [jpegPath, heicPath] = process.argv.slice(2);
const supabaseURL = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
const cookieName = `sb-${supabaseURL.hostname.split(".")[0]}-auth-token`;
const user = { id: "00000000-0000-0000-0000-000000000001", email: "photo-test@example.invalid", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {} };
const session = { user, access_token: "test-token", refresh_token: "test-refresh", token_type: "bearer", expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600 };

for (const [name, browserType, options] of [
  ["Chromium", chromium, {}],
  ["Mobile WebKit", webkit, devices["iPhone 13"]],
]) {
  const browser = await browserType.launch(name === "Chromium" && !existsSync(chromium.executablePath()) ? { channel: "chrome" } : {});
  try {
    const context = await browser.newContext(options);
    await context.addInitScript(() => localStorage.setItem("kr_analytics_consent", "no"));
    await context.addCookies([{ name: cookieName, value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`, url: baseURL }]);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route(`${supabaseURL.origin}/**`, route => route.fulfill({ json: { status: "active", free_analyses_used: 0 } }));
    await page.route("**/api/menu?**", route => route.fulfill({ json: [{ date: new Date().toISOString(), meals: [{ dishes: [{ name: "Broilerikastike" }, { name: "Riisi" }], macros: { kcal: 100, p: 5, h: 10, r: 3 } }] }] }));
    const requests = [];
    let failNext = false;
    await page.route("**/api/analyze", async route => {
      const body = route.request().postDataJSON();
      requests.push(body);
      if (failNext) {
        failNext = false;
        await route.fulfill({ status: 502, json: { error: "Testipalvelu ei ole käytettävissä." } });
      } else {
        await route.fulfill({ json: { menuResults: Object.fromEntries(body.menuItems.map(item => [item, item === "Riisi" ? 150 : 0])), notFound: [] } });
      }
    });
    await page.goto(`${baseURL}/koulu/hanko`);
    await page.getByText("Broilerikastike", { exact: true }).waitFor();
    await page.waitForFunction(() => !document.body.textContent.includes("Tekoäly lukittu"));

    // A large, noisy PNG exercises resizing and the size-bounded encoding.
    const pngBase64 = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 2400;
      canvas.height = 3200;
      const ctx = canvas.getContext("2d");
      const pixels = ctx.createImageData(canvas.width, canvas.height);
      let seed = 123;
      for (let i = 0; i < pixels.data.length; i += 4) {
        for (let j = 0; j < 3; j++) {
          seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
          pixels.data[i + j] = seed >>> 24;
        }
        pixels.data[i + 3] = 255;
      }
      ctx.putImageData(pixels, 0, 0);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    const png = Buffer.from(pngBase64, "base64");
    assert(png.length > 3_000_000, "Fixture must exceed the old image size limit");
    const fixtures = [{ name: "oversized.png", mimeType: "image/png", buffer: png }];
    if (jpegPath) {
      const buffer = await readFile(jpegPath);
      fixtures.push({ name: "meal.jpg", mimeType: "image/jpeg", buffer });
      fixtures.push({ name: "meal.jpg", mimeType: "image/jpg", buffer });
      fixtures.push({ name: "meal.jpg", mimeType: "", buffer });
    }
    if (heicPath) fixtures.push({ name: "meal.heic", mimeType: "image/heic", buffer: await readFile(heicPath) });

    const upload = page.locator('input[type="file"]');
    const preview = page.getByAltText("Ruoka-annoksen esikatselu");
    const analyze = page.getByRole("button", { name: "Analysoi", exact: true });
    for (const fixture of fixtures) {
      await upload.setInputFiles(fixture);
      await preview.waitFor({ timeout: 60_000 });
      const details = await preview.evaluate(async image => {
        await image.decode();
        return { width: image.naturalWidth, height: image.naturalHeight, src: image.src };
      });
      assert(Math.max(details.width, details.height) <= 1600);
      assert(details.src.startsWith("data:image/jpeg;base64,"));
      assert(details.src.length <= 2_000_000);
      const previousCount = requests.length;
      await analyze.click();
      await page.waitForFunction(() => !document.querySelector('img[alt="Ruoka-annoksen esikatselu"]'));
      assert.equal(requests.length, previousCount + 1);
      const request = requests.at(-1);
      assert.equal(request.mimeType, "image/jpeg");
      assert(request.imageData.length <= 2_000_000);
      assert(/^[A-Za-z0-9+/]+={0,2}$/.test(request.imageData));
      console.log(`${name}: ${fixture.name} (${fixture.mimeType || "no MIME"}) ${fixture.buffer.length} bytes -> ${Math.round(request.imageData.length * 3 / 4)} bytes; ${details.width}x${details.height}`);
    }

    // A failed request keeps the prepared photo, and retry sends it again.
    await upload.setInputFiles(fixtures[0]);
    await preview.waitFor();
    failNext = true;
    await analyze.click();
    await page.getByText("Testipalvelu ei ole käytettävissä.", { exact: true }).waitFor();
    assert(await preview.isVisible());
    await page.getByRole("button", { name: "Selvä", exact: true }).click();
    await analyze.click();
    await preview.waitFor({ state: "detached" });

    // Old sessions can contain an uncompressed or unsupported MIME data URL.
    const savedDataUrl = jpegPath
      ? `data:image/jpg;base64,${(await readFile(jpegPath)).toString("base64")}`
      : await page.evaluate(async dataUrl => {
        const image = new Image();
        image.src = dataUrl;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 800;
        canvas.height = 1000;
        canvas.getContext("2d").drawImage(image, 0, 0, 800, 1000);
        return canvas.toDataURL("image/png");
      }, `data:image/png;base64,${pngBase64}`);
    await page.evaluate(dataUrl => sessionStorage.setItem("aiImage", dataUrl), savedDataUrl);
    await page.reload();
    await preview.waitFor();
    await analyze.click();
    await preview.waitFor({ state: "detached" });
    assert.equal(requests.at(-1).mimeType, "image/jpeg");
    assert(requests.at(-1).imageData.length <= 2_000_000);

    // Invalid input gets a local error without consuming an analysis.
    const countBeforeInvalid = requests.length;
    await upload.setInputFiles({ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not an image") });
    await page.getByText("Kuvaa ei voitu avata. Valitse JPG-, PNG-, WebP-, GIF- tai HEIC-kuva.", { exact: true }).waitFor({ timeout: 60_000 });
    assert.equal(requests.length, countBeforeInvalid);
    assert.equal(await preview.count(), 0);
    assert.deepEqual(errors, []);
    console.log(`${name}: retry, saved-session normalization, and invalid-file checks passed`);
  } finally {
    await browser.close();
  }
}
