This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

### AI food analysis

The `/api/analyze` server endpoint uses OpenAI's Responses API with
`gpt-6-luna` for descriptions and meal photos. Existing Supabase authentication,
subscriptions, and free-trial limits still apply.

In the Vercel project, open **Settings → Environment Variables** and add
`OPENAI_API_KEY` with an OpenAI API key to **Production** (and **Preview** if
you want to test preview deployments). Redeploy after saving it. An API key
can be created at <https://platform.openai.com/api-keys>; API usage requires
OpenAI API billing separately from a ChatGPT subscription.

The model defaults to `gpt-6-luna`; `OPENAI_MODEL` is an optional server-side
override. For local development, put these values in `.env.local`. The
`.env.example` file contains empty/example values only; keep the existing
Supabase and Stripe environment variables configured as before.

Meal photos are resized to at most 1600 pixels per edge and converted to JPEG
in the browser before uploading. HEIC/HEIF photos use native decoding when
available and a lazy-loaded converter otherwise. Failed analysis requests keep
the photo available for retry.

To check uploads in Chromium and mobile WebKit, run `npm run build`, start the
app with `npm run start -- --port 3100`, then run `npm run test:photos` in another
terminal. Optional JPEG and HEIC fixture paths can be passed after `--`.
Install the test browsers with `npx playwright install chromium webkit` if needed.
These checks mock authentication and analysis responses without using AI credits.

Never prefix the key with `NEXT_PUBLIC_`, put it into `public/`, or insert it
into a browser bundle or GitHub Pages deployment. The legacy GitHub Pages
and iOS workflows that embedded Gemini secrets have been removed. The
Next.js app requires a server deployment such as Vercel.

Historical Google keys still exist in old public Git commits and the old
`gh-pages` branch. Keep all of those keys revoked; removing the workflows
does not erase Git history. `GEMINI_API_KEY` is no longer used by the app.

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

### Product analytics

PostHog EU is configured through `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` (the public
project token, never a personal API key) and `NEXT_PUBLIC_POSTHOG_HOST`. Both are
configured in Vercel Production. The dashboard is
https://eu.posthog.com/project/249258/dashboard/1122397 .

Tracking starts only after an explicit analytics opt-in; visitors can change
that choice at `/tietosuoja`. Do Not Track is respected. Autocapture, session
replay, surveys, and performance recording are disabled. Event URLs have no
query strings or fragments. Meal photos, meal descriptions, emails, and
passwords are not event properties. Signed-in events use the Supabase UUID.

The dashboard filters `product=koululounaslaskuri` and
`environment=production`, isolating this site from other apps in the same
PostHog project. Payment steps also exclude test payments. `checkout_returned`
is only a browser return, never proof of payment. `subscription_activated` is
sent from a signed Stripe webhook after billing persistence succeeds. Test
traffic is not backfilled into production conversion counts.

### Verification and billing configuration

- `npm run test:security`: concurrent quota reservations/refunds, rate limits,
  origin checks, signed webhooks, database failure retries, and event ordering.
- `npm run test:site`: Chrome and mobile WebKit consent/privacy, trial/settings,
  canonical tags, server HTML, sitemap, security headers, and API auth checks.
- `npm run test:photos`: image preparation and retry regression checks.

Run the browser suites against `npm run start -- --port 3100` after a build.
The site suite uses `SITE_TEST_URL`; the photo suite uses `PHOTO_TEST_URL`.

Production requires live Stripe prices and a live secret key. `/api/plans`
returns verified public pricing and availability; test-mode production checkout
is disabled. Configure Stripe's webhook to `/api/webhook` for
`checkout.session.completed`, `customer.subscription.updated`, and
`customer.subscription.deleted`, and keep its signing secret in
`STRIPE_WEBHOOK_SECRET`. Enable the Stripe Customer Portal for subscription
management. No payment was made during verification.

### Follow-up security and bug review

`npm run test:regressions` checks recovery from menu loading errors, late AI
responses after changing dates or signing out, and subscription refresh after
a checkout return with a delayed initial session. It runs on Chrome and mobile
WebKit without spending AI credits or creating payments.

Authenticated JSON request bodies are bounded before parsing. Checkout retries
reuse a Stripe idempotency key and existing Stripe customers are checked for
active Pro before another purchase. Billing webhooks ignore unrelated products
and preserve a newer active subscription when an older one is canceled.

The browser analytics intake is `/ingest/e/`: it forwards only the bounded
event body and content type/encoding to the configured PostHog ingestion host.
It does not forward browser cookies, Authorization, Referer, or upstream
Set-Cookie. General external analytics rewrites have been removed.
