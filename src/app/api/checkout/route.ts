import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import Stripe from 'stripe';
import { captureServerEvent } from '@/lib/analytics-server';
import { isSameOriginRequest, readLimitedJson, RequestBodyError } from '@/lib/request-security';
import { SITE_URL } from '@/lib/site';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Virheellinen pyyntö." }, { status: 403 });
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return NextResponse.json({ error: "Luvaton pääsy." }, { status: 401 });
    }

    const body = await readLimitedJson(req, 2048);
    const { data: existing, error: subscriptionError } = await supabase.from('subscriptions')
      .select('status, stripe_customer_id').eq('user_id', user.id).maybeSingle();
    if (subscriptionError) return NextResponse.json({ error: "Tilaustietojen tarkistus epäonnistui." }, { status: 503 });
    if (existing?.status === 'active') return NextResponse.json({ error: "Sinulla on jo aktiivinen Pro-tilaus." }, { status: 409 });
    const priceId =
      typeof body === 'object' && body !== null && 'priceId' in body &&
      typeof body.priceId === 'string'
        ? body.priceId
        : '';
    const allowedPriceIds = [
      process.env.NEXT_PUBLIC_STRIPE_MONTHLY_PRICE_ID,
      process.env.NEXT_PUBLIC_STRIPE_YEARLY_PRICE_ID,
      process.env.STRIPE_PRICE_ID,
    ].filter((value): value is string => Boolean(value));

    if (!priceId || !allowedPriceIds.includes(priceId)) {
      return NextResponse.json({ error: "Virheellinen tilaustuote." }, { status: 400 });
    }

    if (process.env.VERCEL_ENV === 'production') {
      const price = await stripe.prices.retrieve(priceId);
      if (!price.livemode || !price.active) return NextResponse.json({ error: "Maksaminen ei ole juuri nyt käytettävissä. Yritä myöhemmin uudelleen." }, { status: 503 });
    }
    if (existing?.stripe_customer_id) {
      const subscriptions = await stripe.subscriptions.list({ customer: existing.stripe_customer_id, status: 'active', limit: 100 });
      if (subscriptions.data.some(subscription => subscription.items.data.some(item => allowedPriceIds.includes(item.price.id)))) {
        return NextResponse.json({ error: "Sinulla on jo aktiivinen Pro-tilaus. Päivitä sivu." }, { status: 409 });
      }
    }
    // Retries and parallel clicks reuse the same payment page during this window.
    const checkoutWindow = Math.floor(Date.now() / 1_800_000);
    const consent = req.headers.get('X-Analytics-Consent') === 'yes' ? 'yes' : 'no';
    const idempotencyKey = createHash('sha256').update(`${user.id}:${priceId}:${consent}:${checkoutWindow}`).digest('hex');
    const checkoutSession = await stripe.checkout.sessions.create({
      mode: 'subscription',
      subscription_data: { metadata: { user_id: user.id, analytics_consent: req.headers.get('X-Analytics-Consent') === 'yes' ? 'yes' : 'no' } },
      ...(existing?.stripe_customer_id ? { customer: existing.stripe_customer_id } : { customer_email: user.email }),
      expires_at: (checkoutWindow + 2) * 1800 + 60,
      client_reference_id: user.id, // Extremely important to link the subscription
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      success_url: `${SITE_URL}/?checkout=success`,
      cancel_url: `${SITE_URL}/?checkout=canceled`,
    }, { idempotencyKey });

    if (req.headers.get('X-Analytics-Consent') === 'yes') {
      await captureServerEvent(user.id, 'checkout_created', { plan: priceId === process.env.NEXT_PUBLIC_STRIPE_YEARLY_PRICE_ID ? 'yearly' : 'monthly', is_test: !checkoutSession.livemode });
    }
    return NextResponse.json({ url: checkoutSession.url });
  } catch (err: unknown) {
    if (err instanceof RequestBodyError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error('Checkout failed', { name: err instanceof Error ? err.name : 'UnknownError' });
    return NextResponse.json(
      { error: 'Maksusession luominen epäonnistui. Yritä myöhemmin uudelleen.' },
      { status: 500 },
    );
  }
}
