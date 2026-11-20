import { SITE_URL } from "@/lib/site";

// Browser POSTs may only originate from this app. Server clients without an
// Origin still have to pass authentication (or the Stripe webhook signature).
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") !== "cross-site";
  return origin === new URL(request.url).origin || origin === SITE_URL;
}

export class RequestBodyError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function readLimitedBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new RequestBodyError("Pyyntö on liian suuri.", 413);
  if (!request.body) throw new RequestBodyError("Virheellinen pyyntö.", 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new RequestBodyError("Pyyntö on liian suuri.", 413);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  } finally { reader.releaseLock(); }
}

export async function readLimitedJson(request: Request, maxBytes: number): Promise<unknown> {
  const bytes = await readLimitedBody(request, maxBytes);
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw new RequestBodyError("Virheellinen JSON-pyyntö.", 400); }
}
