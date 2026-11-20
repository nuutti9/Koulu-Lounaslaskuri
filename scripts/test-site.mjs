import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { gunzipSync } from 'node:zlib';

const base = process.env.SITE_TEST_URL || 'http://localhost:3100';
const school = '/koulu/hanko';
for (const [name, type, launchOptions, device] of [
  ['Chrome', chromium, { channel: 'chrome' }, { viewport: { width: 1280, height: 900 }, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36' }],
  ['Mobile WebKit', webkit, {}, devices['iPhone 13']],
]) {
  const browser = await type.launch(launchOptions);
  try {
    const context = await browser.newContext(device);
    // Emulate a human browser so the SDK bot filter does not discard test events.
    await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
    const page = await context.newPage();
    const navigate = async (url, options) => {
      // Let Next's link prefetches finish before a full document navigation;
      // WebKit reports interrupted RSC prefetches as access-control errors.
      await page.waitForLoadState('networkidle');
      return page.goto(url, options);
    };
    const errors = [];
    const events = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/ingest/**', async route => {
      const req = route.request();
      if (req.method() !== 'POST') return route.continue();
      let body = req.postDataBuffer();
      if (body?.[0] === 31 && body?.[1] === 139) body = gunzipSync(body);
      events.push({ url: req.url(), body: body?.toString() ?? '' });
      return route.fulfill({ status: 200, json: { status: 1 } });
    });
    await navigate(`${base}${school}?code=private-oauth-code#private-anchor`, { timeout: 60000 });
    await page.getByRole('button', { name: 'Ei kiitos', exact: true }).waitFor();
    assert.equal(events.length, 0, 'No analytics before consent');
    await page.getByRole('button', { name: 'Ei kiitos', exact: true }).click();
    await page.getByRole('button', { name: 'Kokeile 3 AI-analyysiä ilmaiseksi', exact: true }).click({ position: { x: 5, y: 18 } });
    await page.getByRole('dialog').waitFor();
    assert.equal(events.length, 0, 'Rejecting analytics must prevent events');
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(), 0);
    await navigate(`${base}/tietosuoja`);
    await page.getByRole('button', { name: 'Muuta analytiikkavalintaa' }).click();
    await page.getByRole('button', { name: 'Salli', exact: true }).click();
    await navigate(`${base}${school}?code=private-oauth-code#private-anchor`, { timeout: 60000 });
    const firstBatch = page.waitForRequest(request => request.url().includes('/ingest/') && request.method() === 'POST', { timeout: 20000 });
    await page.getByRole('button', { name: 'Kokeile 3 AI-analyysiä ilmaiseksi', exact: true }).click({ position: { x: 5, y: 18 } });
    await page.getByRole('dialog').waitFor();
    assert.equal(await page.getByRole('dialog').locator('input, form').count(), 0, 'Only Google sign-in should be offered');
    assert.equal(await page.getByRole('dialog').getByRole('button', { name: /Jatka Googlella/ }).count(), 1);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => localStorage.getItem('kr_analytics_consent') === 'yes');
    await firstBatch;
    await navigate(`${base}/tietoa`);
    assert(events.length > 0, 'Opt-in should send analytics');
    assert(events.some(e => e.body.includes('trial_offer_opened')), 'The trial event must be present in the decoded batch');
    for (const event of events) {
      assert(!event.body.includes('private-oauth-code'), 'OAuth code must be redacted');
      assert(!event.body.includes('private-anchor'), 'URL fragment must be redacted');
    }
    const finalAllowedBatch = page.waitForRequest(request => request.url().includes('/ingest/') && request.method() === 'POST', { timeout: 20000 });
    await navigate(`${base}/tietosuoja`);
    await finalAllowedBatch;
    await page.getByRole('button', { name: 'Muuta analytiikkavalintaa' }).click();
    await page.getByRole('button', { name: 'Ei kiitos', exact: true }).click();
    await navigate(`${base}${school}`, { timeout: 60000 });
    const before = events.length;
    await page.getByRole('button', { name: 'Kokeile 3 AI-analyysiä ilmaiseksi', exact: true }).click({ position: { x: 5, y: 18 } });
    assert.equal(events.length, before, 'Revoking consent stops new events');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.getByRole('button', { name: 'Avaa käyttäjävalikko' }).click();
    await page.getByText('Asetukset', { exact: true }).click();
    await page.getByRole('dialog').waitFor();
    await page.getByRole('switch', { name: 'Tumma tila' }).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
    await page.keyboard.press('Escape');
    assert.deepEqual(errors, []);
    console.log(`${name}: consent, revocation, event privacy, trial dialog, theme, and layout passed (${events.length} captured batches)`);
  } finally { await browser.close(); }
}

for (const path of ['/', '/tietoa', '/tietosuoja', '/robots.txt', '/sitemap.xml']) {
  const response = await fetch(base + path);
  assert.equal(response.status, 200, path);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
}
const html = await (await fetch(base + school, { headers: { 'user-agent': 'Googlebot' } })).text();
assert(html.includes('rel="canonical" href="https://www.koululounaslaskuri.fi/koulu/hanko"'));
assert(html.includes('Päivän valikko'));
assert(!html.includes('skeleton-text'), 'School menu should be present in server HTML');
const map = await (await fetch(base + '/sitemap.xml')).text();
assert.equal((map.match(/<loc>/g) ?? []).length, 154);
const missing = await fetch(base + '/koulu/this-school-does-not-exist', { headers: { 'user-agent': 'Googlebot' } });
assert.equal(missing.status, 404);
for (const path of ['/api/analyze', '/api/checkout', '/api/billing-portal']) {
  const response = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(response.status, 401, path);
}
assert.equal((await fetch(base + '/api/webhook', { method: 'POST', body: '{}' })).status, 400);
assert.equal((await fetch(base + '/api/menu?school=missing-school')).status, 404);
console.log('SEO, sitemap, server-rendered menu, security headers, invalid routes, and unauthenticated API checks passed');
