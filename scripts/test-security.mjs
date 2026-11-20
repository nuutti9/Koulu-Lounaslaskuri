import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import Stripe from 'stripe';

const require = createRequire(import.meta.url);
function load(file, mocks = {}) {
  const compiledModule = { exports: {} };
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new vm.Script(`(function(require,module,exports){${code}\n})`, { filename: file }).runInThisContext()(
    name => name in mocks ? mocks[name] : require(name), compiledModule, compiledModule.exports,
  );
  return compiledModule.exports;
}

function database(initial = null) {
  const db = { row: initial, readError: false, writeError: false };
  db.from = () => {
    let operation = 'select', values, single = false;
    const filters = [];
    const q = {
      select() { return q; },
      update(data) { operation = 'update'; values = data; return q; },
      insert(data) { operation = 'insert'; values = data; return q; },
      upsert(data) { operation = 'upsert'; values = data; return q; },
      eq(field, value) { filters.push([field, value]); return q; },
      is(field, value) { filters.push([field, value]); return q; },
      maybeSingle() { single = true; return q; },
      single() { single = true; return q; },
      async then(resolve, reject) {
        await new Promise(r => setImmediate(r));
        try {
          if (operation === 'select' && db.readError) return resolve({ data: null, error: { code: 'DB_UNAVAILABLE' } });
          if (operation !== 'select' && db.writeError) return resolve({ data: null, error: { code: 'DB_UNAVAILABLE' } });
          if (operation === 'insert') {
            if (db.row) return resolve({ data: null, error: { code: '23505' } });
            db.row = { usage_reset_date: null, ...values };
            return resolve({ data: null, error: null });
          }
          if (operation === 'upsert') { db.row = { ...db.row, ...values }; return resolve({ data: [{ ...db.row }], error: null }); }
          const matches = db.row && filters.every(([k, v]) => (db.row[k] ?? null) === v);
          if (matches && operation === 'update') db.row = { ...db.row, ...values };
          const rows = matches ? [{ ...db.row }] : [];
          return resolve({ data: single ? rows[0] ?? null : rows, error: null });
        } catch (e) { return reject(e); }
      },
    };
    return q;
  };
  return db;
}
const { reserveAnalysis, refundAnalysis } = load('src/lib/analysis-quota.ts');
for (const initiallyExists of [true, false]) {
  const db = database(initiallyExists ? { user_id: 'user-1', status: 'inactive', usage_count: 0, usage_reset_date: null, free_analyses_used: 0 } : null);
  const results = await Promise.allSettled(Array.from({ length: 15 }, () => reserveAnalysis(db, 'user-1')));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 3, 'Concurrent requests must not exceed three trial credits');
  assert.equal(db.row.free_analyses_used, 3);
  assert.equal(db.row.status, 'inactive', 'Analysis must not change billing status');
  await refundAnalysis(db, 'user-1');
  assert.equal(db.row.free_analyses_used, 2);
  await reserveAnalysis(db, 'user-1');
  assert.equal(db.row.free_analyses_used, 3, 'Refunded credit can be used again');
}
const paid = database({ user_id: 'user-1', status: 'active', usage_count: 0, usage_reset_date: null, free_analyses_used: 3 });
for (let i = 0; i < 10; i++) await reserveAnalysis(paid, 'user-1');
await assert.rejects(() => reserveAnalysis(paid, 'user-1'), e => e.status === 429);
assert.equal(paid.row.free_analyses_used, 3, 'Paid requests do not consume trial credits');
const unavailable = database(); unavailable.readError = true;
await assert.rejects(() => reserveAnalysis(unavailable, 'user-1'), e => e.status === 503);
const writeFailure = database({ user_id: 'user-1', status: 'inactive', usage_count: 0, usage_reset_date: null, free_analyses_used: 0 }); writeFailure.writeError = true;
await assert.rejects(() => reserveAnalysis(writeFailure, 'user-1'), e => e.status === 503);
console.log('Quota concurrency, initialization, refunds, rate limits, and fail-closed checks passed');

const { isSameOriginRequest } = load('src/lib/request-security.ts', { '@/lib/site': { SITE_URL: 'https://www.koululounaslaskuri.fi' } });
assert.equal(isSameOriginRequest(new Request('https://www.koululounaslaskuri.fi/api/checkout', { headers: { origin: 'https://evil.example' } })), false);
assert.equal(isSameOriginRequest(new Request('https://www.koululounaslaskuri.fi/api/checkout', { headers: { origin: 'https://www.koululounaslaskuri.fi' } })), true);
assert.equal(isSameOriginRequest(new Request('https://www.koululounaslaskuri.fi/api/checkout', { headers: { 'sec-fetch-site': 'cross-site' } })), false);
const { readLimitedJson } = load('src/lib/request-security.ts', { '@/lib/site': { SITE_URL: 'https://www.koululounaslaskuri.fi' } });
assert.deepEqual(await readLimitedJson(new Request('http://localhost', { method: 'POST', body: '{"ok":true}' }), 100), { ok: true });
await assert.rejects(() => readLimitedJson(new Request('http://localhost', { method: 'POST', body: '{broken}' }), 100), e => e.status === 400);
await assert.rejects(() => readLimitedJson(new Request('http://localhost', { method: 'POST', body: 'x'.repeat(101) }), 100), e => e.status === 413);
console.log('Cross-origin and request body size/JSON checks passed');

process.env.STRIPE_SECRET_KEY = 'sk_test_fixture';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_fixture';
process.env.NEXT_PUBLIC_STRIPE_MONTHLY_PRICE_ID = 'price_fixture';
const realStripe = new Stripe('sk_test_fixture');
let billingDB;
let currentSubscription;
let otherActiveSubscriptions = [];
const checkoutCalls = [];
class StripeFixture {
  webhooks = realStripe.webhooks;
  checkout = { sessions: { create: async (parameters, options) => {
    checkoutCalls.push({ parameters, options });
    return { url: 'https://checkout.stripe.com/c/pay/fixture', livemode: false };
  } } };
  subscriptions = { retrieve: async () => currentSubscription, list: async () => ({ data: otherActiveSubscriptions }) };
}
const { POST } = load('src/app/api/webhook/route.ts', {
  stripe: StripeFixture,
  '@supabase/supabase-js': { createClient: () => billingDB },
  '@/lib/analytics-server': { captureServerEvent: async () => {} },
});
const eventFor = type => ({ id: 'evt_fixture', type, data: { object: currentSubscription }, created: Math.floor(Date.now() / 1000), livemode: false });
async function deliver(event) {
  const payload = JSON.stringify(event);
  const signature = realStripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  return POST(new Request('http://localhost/api/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': signature } }));
}
assert.equal((await POST(new Request('http://localhost/api/webhook', { method: 'POST', body: '{}' }))).status, 400);
assert.equal((await POST(new Request('http://localhost/api/webhook', { method: 'POST', body: '{}', headers: { 'stripe-signature': 'invalid' } }))).status, 400);
currentSubscription = { id: 'sub_fixture', status: 'canceled', customer: 'cus_fixture', metadata: { user_id: 'user-1' }, items: { data: [{ current_period_end: 1800000000, price: { id: 'price_fixture' } }] } };
billingDB = database({ user_id: 'user-1', status: 'active', free_analyses_used: 2 });
assert.equal((await deliver(eventFor('customer.subscription.deleted'))).status, 200);
assert.equal(billingDB.row.status, 'canceled');
assert.equal(billingDB.row.current_period_end, new Date(1800000000 * 1000).toISOString());
assert.equal(billingDB.row.free_analyses_used, 2, 'Billing updates preserve usage counters');
billingDB.writeError = true;
assert.equal((await deliver(eventFor('customer.subscription.updated'))).status, 500, 'Stripe must retry database failures');
billingDB.writeError = false;
const oldEvent = eventFor('customer.subscription.updated'); oldEvent.data.object = { ...currentSubscription, status: 'active' };
assert.equal((await deliver(oldEvent)).status, 200);
assert.equal(billingDB.row.status, 'canceled', 'An old event cannot restore canceled access');
console.log('Signed webhook, current API billing periods, retry, and event ordering checks passed');

process.env.NEXT_PUBLIC_STRIPE_MONTHLY_PRICE_ID = 'price_fixture';
otherActiveSubscriptions = [{ ...currentSubscription, id: 'sub_newer', status: 'active' }];
assert.equal((await deliver(eventFor('customer.subscription.deleted'))).status, 200);
assert.equal(billingDB.row.status, 'active', 'Canceling an older subscription must preserve a newer active one');
otherActiveSubscriptions = [];
billingDB.row.stripe_customer_id = 'cus_newer';
assert.equal((await deliver(eventFor('customer.subscription.deleted'))).status, 200);
assert.equal(billingDB.row.status, 'active', 'Old customer cancellation must not revoke the current customer');
console.log('Old subscription/customer cancellation regression checks passed');

const checkoutDB = database({ user_id: 'user-1', status: 'inactive', stripe_customer_id: 'cus_fixture' });
checkoutDB.auth = { getUser: async () => ({ data: { user: { id: 'user-1', email: 'fixture@example.invalid' } }, error: null }) };
const { POST: checkoutPost } = load('src/app/api/checkout/route.ts', {
  stripe: StripeFixture,
  '@/utils/supabase/server': { createClient: async () => checkoutDB },
  '@/lib/analytics-server': { captureServerEvent: async () => {} },
  '@/lib/request-security': { isSameOriginRequest, readLimitedJson, RequestBodyError: load('src/lib/request-security.ts', { '@/lib/site': { SITE_URL: 'https://www.koululounaslaskuri.fi' } }).RequestBodyError },
  '@/lib/site': { SITE_URL: 'https://www.koululounaslaskuri.fi' },
});
const checkoutRequest = (priceId = 'price_fixture') => new Request('https://www.koululounaslaskuri.fi/api/checkout', { method: 'POST', body: JSON.stringify({ priceId }) });
assert.equal((await checkoutPost(checkoutRequest('price_untrusted'))).status, 400);
assert.equal((await checkoutPost(checkoutRequest())).status, 200);
assert.equal((await checkoutPost(checkoutRequest())).status, 200);
assert.equal(checkoutCalls[0].options.idempotencyKey, checkoutCalls[1].options.idempotencyKey, 'Retry must reuse the Stripe idempotency key');
assert.equal(checkoutCalls[0].parameters.customer, 'cus_fixture', 'Repeat purchases must reuse the linked Stripe customer');
otherActiveSubscriptions = [{ ...currentSubscription, status: 'active' }];
assert.equal((await checkoutPost(checkoutRequest())).status, 409, 'Stripe active status must block another purchase even if the database is stale');
assert.equal(checkoutCalls.length, 2);
console.log('Checkout price allowlist, customer reuse, retry idempotency, and active-subscription guard passed');

const beforeUnrelatedProduct = JSON.stringify(billingDB.row);
currentSubscription = { ...currentSubscription, status: 'active', items: { data: [{ current_period_end: 1800000000, price: { id: 'price_another_app' } }] } };
assert.equal((await deliver(eventFor('customer.subscription.updated'))).status, 200);
assert.equal(JSON.stringify(billingDB.row), beforeUnrelatedProduct, 'Another product must never grant Pro access');
console.log('Unrelated Stripe product isolation passed');

otherActiveSubscriptions = [];
currentSubscription = { ...currentSubscription, status: 'canceled', current_period_end: 1800000000, items: { data: [{ price: { id: 'price_fixture' } }] } };
billingDB.row.stripe_customer_id = 'cus_fixture';
assert.equal((await deliver(eventFor('customer.subscription.deleted'))).status, 200);
assert.equal(billingDB.row.status, 'canceled');
console.log('Older Stripe webhook API period compatibility passed');

const requestSecurity = load('src/lib/request-security.ts', { '@/lib/site': { SITE_URL: 'https://www.koululounaslaskuri.fi' } });
const { POST: analyticsIntake } = load('src/app/ingest/e/route.ts', { '@/lib/request-security': requestSecurity });
process.env.NEXT_PUBLIC_POSTHOG_HOST = 'https://eu.i.posthog.com';
const originalFetch = globalThis.fetch;
const forwarded = [];
try {
  globalThis.fetch = async (url, options) => {
    forwarded.push({ url: String(url), options });
    return new Response('{"status":1}', { headers: { 'content-type': 'application/json', 'set-cookie': 'upstream-secret=bad' } });
  };
  const response = await analyticsIntake(new Request('https://www.koululounaslaskuri.fi/ingest/e/?v=1', {
    method: 'POST', body: '{"batch":[]}', headers: { cookie: 'sb-auth-token=private-session', authorization: 'Bearer private-token', referer: 'https://www.koululounaslaskuri.fi/?code=private-code', 'content-type': 'application/json' },
  }));
  assert.equal(response.status, 200);
  assert.equal(forwarded.length, 1);
  for (const name of ['cookie', 'authorization', 'referer', 'origin']) assert.equal(forwarded[0].options.headers.has(name), false, `${name} must not leave the app`);
  assert.equal(response.headers.has('set-cookie'), false);
  assert.equal((await analyticsIntake(new Request('https://www.koululounaslaskuri.fi/ingest/e/', { method: 'POST', body: '{}', headers: { 'content-length': '1000001' } }))).status, 413);
  assert.equal(forwarded.length, 1, 'Oversized analytics requests must not reach the upstream');
} finally { globalThis.fetch = originalFetch; }
console.log('Analytics intake strips authentication cookies/headers and upstream cookies; size limits passed');
