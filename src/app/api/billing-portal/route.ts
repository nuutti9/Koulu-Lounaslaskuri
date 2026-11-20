import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createClient } from '@/utils/supabase/server';
import { isSameOriginRequest } from '@/lib/request-security';
import { SITE_URL } from '@/lib/site';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Virheellinen pyyntö.' }, { status: 403 });
  try {
    const db = await createClient();
    const { data: { user }, error: authError } = await db.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'Kirjaudu sisään.' }, { status: 401 });
    const { data, error } = await db.from('subscriptions').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
    if (error) return NextResponse.json({ error: 'Tilaustietojen haku epäonnistui.' }, { status: 503 });
    if (!data?.stripe_customer_id) return NextResponse.json({ error: 'Hallittavaa tilausta ei löytynyt.' }, { status: 404 });
    const session = await stripe.billingPortal.sessions.create({ customer: data.stripe_customer_id, return_url: SITE_URL });
    return NextResponse.json({ url: session.url });
  } catch {
    return NextResponse.json({ error: 'Tilauksen hallintaa ei voitu avata. Ota yhteyttä: Koululounaslaskuri@gmail.com' }, { status: 502 });
  }
}
