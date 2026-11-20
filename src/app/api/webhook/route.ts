import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { captureServerEvent } from '@/lib/analytics-server';
import { createClient } from '@supabase/supabase-js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

export async function POST(req: Request) {
  const signature = req.headers.get('stripe-signature');
  if (!signature) return new NextResponse('No signature', { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), signature, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return new NextResponse('Invalid signature', { status: 400 });
  }

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    let subscriptionId: string | undefined;
    let userId: string | undefined;
    let deletedSubscription: Stripe.Subscription | undefined;
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== 'subscription' || !session.subscription || !session.client_reference_id) {
        return new NextResponse(null, { status: 200 });
      }
      subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
      userId = session.client_reference_id;
    } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      const subscription = event.data.object as Stripe.Subscription;
      subscriptionId = subscription.id;
      if (event.type === 'customer.subscription.deleted') deletedSubscription = subscription;
    } else {
      return new NextResponse(null, { status: 200 });
    }

    // Retrieve current state so an old/retried event cannot restore an expired
    // subscription. Deleted subscriptions are already terminal.
    let subscription = deletedSubscription ?? await stripe.subscriptions.retrieve(subscriptionId);
    const allowedPriceIds = [process.env.NEXT_PUBLIC_STRIPE_MONTHLY_PRICE_ID, process.env.NEXT_PUBLIC_STRIPE_YEARLY_PRICE_ID, process.env.STRIPE_PRICE_ID].filter(Boolean);
    if (!subscription.items.data.some(item => allowedPriceIds.includes(item.price.id))) {
      // This Stripe account can contain products unrelated to this app.
      return new NextResponse(null, { status: 200 });
    }
    if (process.env.VERCEL_ENV === 'production' && !event.livemode) return new NextResponse('Wrong billing mode', { status: 400 });
    userId ??= subscription.metadata.user_id;
    const customerId = typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id;
    if (subscription.status !== 'active') {
      // A late cancellation for an older purchase must not revoke a newer Pro.
      const active = await stripe.subscriptions.list({ customer: customerId, status: 'active', limit: 100 });
      const replacement = active.data.find(candidate => candidate.items.data.some(item => allowedPriceIds.includes(item.price.id)) &&
        (!userId || !candidate.metadata.user_id || candidate.metadata.user_id === userId));
      if (replacement) subscription = replacement;
      if (userId) {
        const { data: current, error } = await db.from('subscriptions').select('status, stripe_customer_id').eq('user_id', userId).maybeSingle();
        if (error) throw new Error('Could not check current subscription');
        if (current?.status === 'active' && current.stripe_customer_id && current.stripe_customer_id !== customerId) {
          return new NextResponse(null, { status: 200 });
        }
      }
    }
    const item = subscription.items.data.find(item => allowedPriceIds.includes(item.price.id));
    if (!item) throw new Error('Subscription has no items');
    const legacyPeriod = (subscription as Stripe.Subscription & { current_period_end?: number }).current_period_end;
    const periodEnd = item.current_period_end ?? legacyPeriod;
    if (typeof periodEnd !== 'number' || !Number.isFinite(periodEnd)) throw new Error('Missing subscription period');
    const changes = {
      stripe_customer_id: customerId,
      status: subscription.status,
      current_period_end: new Date(periodEnd * 1000).toISOString(),
      price_id: item.price.id,
    };
    // Upsert only billing fields; never reset the trial/usage counters.
    const result = userId
      ? await db.from('subscriptions').upsert({ user_id: userId, ...changes }, { onConflict: 'user_id' }).select('user_id')
      : await db.from('subscriptions').update(changes).eq('stripe_customer_id', customerId).select('user_id');
    if (result.error || !result.data?.length) throw new Error('Subscription persistence failed');
    if (event.type === 'checkout.session.completed' && subscription.status === 'active' &&
        subscription.metadata.analytics_consent === 'yes' && userId &&
        (event.data.object as Stripe.Checkout.Session).payment_status === 'paid') {
      await captureServerEvent(userId, 'subscription_activated', {
        $insert_id: event.id, is_test: !event.livemode, plan: item.price.recurring?.interval === 'year' ? 'yearly' : 'monthly',
      });
    }
    return new NextResponse(null, { status: 200 });
  } catch {
    // Supabase returns errors instead of throwing. Send 500 so Stripe retries.
    console.error('Billing webhook could not synchronize subscription');
    return new NextResponse('Subscription sync failed', { status: 500 });
  }
}
