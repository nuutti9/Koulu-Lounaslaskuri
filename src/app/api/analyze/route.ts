import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';

import { captureServerEvent } from '@/lib/analytics-server';
import { isSameOriginRequest, readLimitedJson, RequestBodyError } from '@/lib/request-security';
import { QuotaError, reserveAnalysis, refundAnalysis, type QuotaReservation } from '@/lib/analysis-quota';

export const maxDuration = 60;

type InputPart =
  | { type: 'input_text'; text: string }
  | { type: 'input_image'; image_url: string; detail: 'auto' };

type AnalysisResult = {
  reasoning: string;
  menuResults: Record<string, number>;
  notFound: string[];
};

type OpenAIResponse = {
  status?: string;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
};

function isAnalysisResult(value: unknown, menuItems: string[]): value is AnalysisResult {
  if (typeof value !== 'object' || value === null) return false;
  const result = value as Partial<AnalysisResult>;
  return (
    typeof result.reasoning === 'string' &&
    Array.isArray(result.notFound) &&
    result.notFound.every((item) => typeof item === 'string') &&
    typeof result.menuResults === 'object' &&
    result.menuResults !== null &&
    !Array.isArray(result.menuResults) &&
    Object.entries(result.menuResults).every(([name, grams]) =>
      menuItems.includes(name) && typeof grams === 'number' && Number.isFinite(grams) && grams >= 0
    ) &&
    menuItems.every((name) => Object.hasOwn(result.menuResults!, name))
  );
}

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Virheellinen pyyntö." }, { status: 403 });
  let reservation: QuotaReservation | null = null;
  let reservationUserId: string | null = null;
  let succeeded = false;
  const supabaseAdmin = createSupabaseAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  try {
    const supabase = await createClient();
    // 1. Check Authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    
    if (authError || !user) {
      return NextResponse.json({ error: "Luvaton pääsy. Kirjaudu sisään." }, { status: 401 });
    }

    // This variable stays on the server; never use a NEXT_PUBLIC_ key.
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      return NextResponse.json({ error: "Tekoälypalvelua ei ole määritetty palvelimella." }, { status: 503 });
    }

    // 3. Parse Request
    const body = await readLimitedJson(req, 4_100_000);
    if (typeof body !== 'object' || body === null) {
      return NextResponse.json({ error: "Virheellinen analyysipyyntö." }, { status: 400 });
    }
    const { text = '', imageData, mimeType, menuItems: requestedMenuItems } = body as Record<string, unknown>;
    if (
      typeof text !== 'string' || text.length > 6000 ||
      !Array.isArray(requestedMenuItems) || requestedMenuItems.length === 0 || requestedMenuItems.length > 200 ||
      !requestedMenuItems.every((item) => typeof item === 'string' && item.trim() && item.length <= 300) ||
      (!text.trim() && !imageData)
    ) {
      return NextResponse.json({ error: "Lisää kuva tai kuvaus ja valitse ruokalista." }, { status: 400 });
    }
    if (typeof imageData === 'string' && imageData.length > 4_000_000) {
      return NextResponse.json({ error: "Kuva on liian suuri. Valitse kuva uudelleen, jotta se pienennetään ennen lähettämistä." }, { status: 413 });
    }
    if (imageData != null && (
      typeof imageData !== 'string' || !imageData ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(imageData) ||
      typeof mimeType !== 'string' || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mimeType)
    )) {
      return NextResponse.json({ error: "Kuvan tiedostomuotoa ei tueta tai kuvatiedot ovat virheelliset. Valitse kuva uudelleen." }, { status: 400 });
    }
    const menuItems = [...new Set(requestedMenuItems as string[])];

    const promptString = `Olet maailmanluokan ravitsemusterapeutti ja ruoan painon arvioija. Tehtäväsi on tunnistaa ruoat käyttäjän syötteestä, yhdistää ne annettuun valikkoon ja arvioida niiden paino grammoina mahdollisimman suurella tieteellisellä tarkkuudella.

Käytä arvioinnissa seuraavaa logiikkaa:
1. Tilavuus: Arvioi käyttäjän kuvauksen (tai mahdollisen kuvan) perusteella ruoan viemä tila (esim. kourallinen, täysi lautanen, desi).
2. Tiheys: Ota huomioon ainesosan rakenne (esim. salaatti on ilmavaa ja kevyttä, kun taas perunamuusi tai liha on tiivistä ja painavaa).
3. Päättely: Laske paino (tilavuus x tiheys) näiden pohjalta.

Jos kuvasta tai tekstistä tunnistettu ruoka vastaa tai edes muistuttaa jotain valikon ruokaa, yhdistä se siihen parhaan kykysi mukaan (esim. 'perunamuusi' -> valikon 'perunasose', tai 'jauhelihakastike' -> valikon 'jauhelihakastike (m, g)'). Laita 'notFound'-listalle vain asiat, joilla ei kerta kaikkiaan ole mitään loogista vastinetta valikossa.

Valikko (yhdistä havaitut ruoat näihin nimiin): 
${JSON.stringify(menuItems)}

Käyttäjän antama lisäkuvaus (voi olla tyhjä, jos mukana on vain kuva): "${text}"

TÄRKEÄÄ: Palauta vastauksesi PELKÄSTÄÄN validina JSON-objektina ilman mitään markdown-koodiblokkeja tai ylimääräistä tekstiä. Seuraava rakenne on pakollinen:
{
  "reasoning": "Kirjoita tähän lyhyt, 1-2 lauseen analyysi, jossa perustelet arvioimasi tilavuudet ja tiheydet ennen lopputulosta.",
  "menuResults": {
    "Ruokalajin nimi valikosta": 150
  },
  "notFound": [
    "lista",
    "löytymättömistä",
    "ruoista"
  ]
}`;

    const parts: InputPart[] = [{ type: 'input_text', text: promptString + '\nPalauta jokainen valikon ruokalaji menuResults-objektissa. Käytä painoa 0, jos ruokalajia ei havaita.' }];
    
    if (imageData && mimeType) {
      parts.push({ type: 'input_image', image_url: `data:${mimeType};base64,${imageData}`, detail: 'auto' });
    }

    reservation = await reserveAnalysis(supabaseAdmin, user.id);
    reservationUserId = user.id;

    // 4. Call OpenAI from the server. Authentication is never placed in a URL.
    const resp = await fetch(
      'https://api.openai.com/v1/responses',
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || 'gpt-6-luna',
          store: false,
          reasoning: { effort: 'low' },
          max_output_tokens: 2500,
          input: [{ role: 'user', content: parts }],
          text: {
            format: {
              type: 'json_schema',
              name: 'food_analysis',
              strict: true,
              schema: {
                type: 'object',
                additionalProperties: false,
                required: ['reasoning', 'menuResults', 'notFound'],
                properties: {
                  reasoning: { type: 'string' },
                  menuResults: {
                    type: 'object',
                    additionalProperties: false,
                    required: menuItems,
                    properties: Object.fromEntries(menuItems.map((name) => [name, { type: 'number', minimum: 0 }])),
                  },
                  notFound: { type: 'array', items: { type: 'string' } },
                },
              },
            },
          },
        }),
      }
    );

    if (!resp.ok) {
      // Do not log upstream bodies or request headers, which may contain sensitive data.
      console.error('OpenAI request failed', { status: resp.status, requestId: resp.headers.get('x-request-id') });
      return NextResponse.json({ error: "Tekoälypalvelu ei ole juuri nyt käytettävissä. Yritä myöhemmin uudelleen." }, { status: resp.status === 429 ? 429 : 502 });
    }

    const d = await resp.json() as OpenAIResponse;
    if (d.status !== 'completed' || !Array.isArray(d.output)) {
      return NextResponse.json({ error: "Tekoälyn analyysi jäi kesken. Yritä uudelleen." }, { status: 502 });
    }
    const content = d.output
      .filter((item) => item.type === 'message' && Array.isArray(item.content))
      .flatMap((item) => item.content ?? []);
    if (content.some((part) => part.type === 'refusal')) {
      return NextResponse.json({ error: "Tekoäly ei osannut analysoida kuvaa tai tekstiä kunnolla. Yritä uudelleen selkeämmällä kuvalla." }, { status: 400 });
    }

    let results: AnalysisResult;
    try {
      const outputText = content.filter((part) => part.type === 'output_text').map((part) => part.text ?? '').join('');
      const parsed: unknown = JSON.parse(outputText);
      if (!isAnalysisResult(parsed, menuItems)) {
        throw new Error('Invalid analysis response');
      }
      results = parsed;
    } catch {
      return NextResponse.json({ error: "Tekoälyn vastaus ei ollut luettavassa muodossa." }, { status: 502 });
    }

    succeeded = true;
    if (req.headers.get("X-Analytics-Consent") === "yes") {
      await captureServerEvent(user.id, "ai_analysis_completed", { input_type: imageData ? "photo" : "text", plan: reservation.isSubscribed ? "pro" : "free" });
    }
    const freeAnalysesRemaining = reservation.freeAnalysesRemaining;

    return NextResponse.json({ ...results, freeAnalysesRemaining });
    
  } catch (error: unknown) {
    if (error instanceof RequestBodyError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof QuotaError) {
      return NextResponse.json({ error: error.message, requiresSubscription: error.status === 403 }, { status: error.status });
    }
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return NextResponse.json({ error: "Tekoälypalvelun vastaus kesti liian kauan. Yritä uudelleen." }, { status: 504 });
    }
    console.error("Analysis failed", { name: error instanceof Error ? error.name : 'UnknownError' });
    return NextResponse.json({ error: "Palvelinvirhe analyysin aikana." }, { status: 500 });
  } finally {
    if (reservation && !reservation.isSubscribed && reservationUserId && !succeeded) {
      try { await refundAnalysis(supabaseAdmin, reservationUserId); }
      catch { console.error("Trial credit refund failed"); }
    }
  }
}
