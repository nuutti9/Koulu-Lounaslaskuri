import { isSameOriginRequest, readLimitedBody, RequestBodyError } from '@/lib/request-security';

// Explicit forwarding prevents session cookies, Authorization and Referer from
// leaving the app through an external rewrite. Only the event intake is exposed.
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return new Response(null, { status: 403 });
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (!host || !['https://eu.i.posthog.com', 'https://us.i.posthog.com'].includes(host)) {
    return new Response(null, { status: 503 });
  }
  try {
    const body = await readLimitedBody(request, 1_000_000);
    const headers = new Headers();
    const contentType = request.headers.get('content-type');
    const contentEncoding = request.headers.get('content-encoding');
    if (contentType) headers.set('Content-Type', contentType);
    if (contentEncoding === 'gzip') headers.set('Content-Encoding', 'gzip');
    const target = new URL('/e/', host);
    target.search = new URL(request.url).search;
    const upstream = await fetch(target, {
      method: 'POST', headers, body: new Uint8Array(body).buffer,
      redirect: 'error', signal: AbortSignal.timeout(8000), cache: 'no-store',
    });
    // Never relay upstream cookies or redirects back to this domain.
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof RequestBodyError) return new Response(null, { status: error.status });
    return new Response(null, { status: 502 });
  }
}
