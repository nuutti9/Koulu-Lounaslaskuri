import { NextResponse } from 'next/server';
import Stripe from 'stripe';
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

export async function GET() {
  try {
    const ids = [process.env.NEXT_PUBLIC_STRIPE_MONTHLY_PRICE_ID, process.env.NEXT_PUBLIC_STRIPE_YEARLY_PRICE_ID];
    if (ids.some(id => !id)) throw new Error('Missing plans');
    const [monthly, yearly] = await Promise.all(ids.map(id => stripe.prices.retrieve(id!)));
    if (![monthly, yearly].every(price => price.active && price.currency === 'eur' && price.unit_amount !== null) ||
        monthly.recurring?.interval !== 'month' || yearly.recurring?.interval !== 'year') throw new Error('Invalid plans');
    const isTestMode = !monthly.livemode || !yearly.livemode;
    return NextResponse.json({
      monthly: monthly.unit_amount! / 100,
      yearly: yearly.unit_amount! / 100,
      currency: 'EUR',
      isTestMode,
      available: process.env.VERCEL_ENV !== 'production' || !isTestMode,
    }, { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300' } });
  } catch {
    return NextResponse.json({ error: 'Tilaushintoja ei voitu hakea. Yritä hetken kuluttua uudelleen.' }, { status: 503 });
  }
}
