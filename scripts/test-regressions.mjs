import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import nextEnv from '@next/env';
nextEnv.loadEnvConfig(process.cwd());
const base = process.env.SITE_TEST_URL || 'http://localhost:3100';
const supabase = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL);
const cookieName = `sb-${supabase.hostname.split('.')[0]}-auth-token`;
const user = { id: '00000000-0000-0000-0000-000000000001', email: 'test@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} };
const session = { user, access_token: 'test-token', refresh_token: 'test-refresh', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600 };
const menu = [0, 1].map(day => ({ date: new Date(Date.now() + day * 86400000).toISOString(), meals: [{ dishes: [{ name: day ? 'Pasta' : 'Riisi' }], macros: { kcal: 100, p: 5, h: 10, r: 3 } }] }));
for (const [name, type, launchOptions, options] of [
  ['Chrome', chromium, { channel: 'chrome' }, {}],
  ['Mobile WebKit', webkit, {}, devices['iPhone 13']],
]) {
  const browser = await type.launch(launchOptions);
  try {
    const context = await browser.newContext(options);
    await context.addCookies([{ name: cookieName, value: `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`, url: base }]);
    await context.addInitScript(() => {
      localStorage.setItem('kr_analytics_consent', 'no');
      const original = window.fetch;
      window.fetch = (input, init) => {
        if (input === '/api/analyze') {
          // Deliberately ignore AbortSignal: stale-response protection must work
          // even when transport cancellation loses a race with the response.
          return new Promise(resolve => { window.completeAuditAnalysis = () => resolve(new Response(JSON.stringify({ menuResults: { Riisi: 150, Pasta: 0 }, notFound: [] }), { status: 200, headers: { 'content-type': 'application/json' } })); });
        }
        return original(input, init);
      };
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    let subscriptionReads = 0;
    await page.route(`${supabase.origin}/**`, route => {
      if (route.request().url().includes('/rest/v1/subscriptions')) {
        subscriptionReads++;
        return route.fulfill({ json: { status: 'active', free_analyses_used: 0 } });
      }
      return route.fulfill({ status: 204 });
    });
    let failMenu = true;
    await page.route('**/api/menu?**', route => failMenu
      ? route.fulfill({ status: 503, json: { error: 'temporary' } })
      : route.fulfill({ json: menu }));
    await page.goto(`${base}/koulu/hanko`, { timeout: 60000 });
    await page.getByText('Ruokalistan lataaminen epäonnistui', { exact: true }).waitFor();
    failMenu = false;
    await page.getByRole('button', { name: 'Yritä uudelleen', exact: true }).click();
    await page.getByText('Riisi', { exact: true }).waitFor();
    assert.equal(await page.getByText('Ruokalistan lataaminen epäonnistui', { exact: true }).count(), 0, 'Retry must clear the error state');
    await page.getByRole('textbox', { name: 'Kuvaile annoksesi' }).fill('riisiä');
    await page.getByRole('button', { name: 'Analysoi', exact: true }).click();
    await page.waitForFunction(() => typeof window.completeAuditAnalysis === 'function');
    await page.locator('.scroll-area').evaluate(element => element.scrollTop = 0);
    await page.waitForFunction(() => !document.querySelector('header').classList.contains('scrolled'));
    await page.locator('.date-dropdown').click();
    await page.locator('.custom-date-item').nth(1).click();
    await page.getByText('Pasta', { exact: true }).waitFor();
    await page.evaluate(() => window.completeAuditAnalysis());
    // Rendering the next frame also drains the resolved response task.
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await page.getByRole('spinbutton', { name: 'Pasta, määrä', exact: true }).inputValue(), '', 'An old analysis must not write to a different date');
    assert.equal(await page.getByRole('button', { name: 'Analysoi', exact: true }).getAttribute('class'), 'btn-primary ', 'Changing dates cancels the busy state');
    const beforeCheckout = subscriptionReads;
    await page.goto(`${base}/koulu/hanko?checkout=success`, { timeout: 60000 });
    await page.waitForURL(url => !url.searchParams.has('checkout'));
    await page.waitForFunction(() => document.querySelector('.auth-status-label')?.textContent?.includes('Pro'));
    const poll = await page.waitForResponse(response => response.url().includes('/rest/v1/subscriptions'), { timeout: 6000 });
    assert.equal(poll.status(), 200);
    assert(subscriptionReads > beforeCheckout + 1, 'Successful checkout must poll after the initial session resolves');
    await page.getByRole('textbox', { name: 'Kuvaile annoksesi' }).fill('riisiä');
    await page.getByRole('button', { name: 'Analysoi', exact: true }).click();
    await page.waitForFunction(() => typeof window.completeAuditAnalysis === 'function');
    await page.getByRole('button', { name: 'Avaa käyttäjävalikko' }).click();
    await page.getByText('Kirjaudu ulos', { exact: true }).click();
    await page.waitForFunction(() => document.querySelector('#auth-btn')?.textContent?.includes('Kirjaudu'));
    await page.evaluate(() => window.completeAuditAnalysis());
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await page.getByRole('spinbutton', { name: 'Riisi, määrä', exact: true }).inputValue(), '', 'An old analysis must not restore the signed-out user data');
    assert.equal(await page.getByRole('textbox', { name: 'Kuvaile annoksesi' }).inputValue(), '');
    assert.equal(await page.getByRole('textbox', { name: 'Kuvaile annoksesi' }).isDisabled(), true);
    assert.deepEqual(errors, []);
    console.log(`${name}: menu retry, late analysis/date change, and delayed checkout session checks passed`);
  } finally { await browser.close(); }
}
