import type { SupabaseClient } from "@supabase/supabase-js";

export type QuotaReservation = {
  isSubscribed: boolean;
  freeAnalysesRemaining: number | null;
};

export class QuotaError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

// Compare-and-swap in Postgres: simultaneous requests cannot all spend the same
// credit. Billing fields are never written by the analysis endpoint.
export async function reserveAnalysis(db: SupabaseClient, userId: string): Promise<QuotaReservation> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: row, error } = await db.from("subscriptions")
      .select("status, usage_count, usage_reset_date, free_analyses_used")
      .eq("user_id", userId).maybeSingle();
    if (error) throw new QuotaError("Käyttöoikeuden tarkistus epäonnistui. Yritä myöhemmin uudelleen.", 503);
    if (!row) {
      const { error: insertError } = await db.from("subscriptions").insert({
        user_id: userId, status: "inactive", usage_count: 0, free_analyses_used: 0,
      });
      if (insertError && insertError.code !== "23505") throw new QuotaError("Kokeilun alustus epäonnistui.", 503);
      continue;
    }

    const isSubscribed = row.status === "active";
    const freeUsed = row.free_analyses_used ?? 0;
    if (!isSubscribed && freeUsed >= 3) throw new QuotaError("Kolme ilmaista analyysiä on käytetty. Jatka Pro-tilauksella.", 403);
    const now = new Date();
    const reset = !row.usage_reset_date || now.getTime() - new Date(row.usage_reset_date).getTime() >= 60_000;
    const usage = reset ? 0 : (row.usage_count ?? 0);
    if (usage >= 10) throw new QuotaError("Liian monta analyysipyyntöä. Odota minuutti ja yritä uudelleen.", 429);

    let update = db.from("subscriptions").update({
      usage_count: usage + 1,
      usage_reset_date: reset ? now.toISOString() : row.usage_reset_date,
      free_analyses_used: isSubscribed ? freeUsed : freeUsed + 1,
    }).eq("user_id", userId);
    for (const field of ["status", "usage_count", "usage_reset_date", "free_analyses_used"] as const) {
      update = row[field] == null ? update.is(field, null) : update.eq(field, row[field]);
    }
    const result = await update.select("user_id");
    if (result.error) throw new QuotaError("Käyttörajan tallennus epäonnistui.", 503);
    if (result.data?.length) return { isSubscribed, freeAnalysesRemaining: isSubscribed ? null : 3 - freeUsed - 1 };
  }
  throw new QuotaError("Toinen analyysi on jo käynnissä. Yritä hetken kuluttua uudelleen.", 429);
}

export async function refundAnalysis(db: SupabaseClient, userId: string): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await db.from("subscriptions").select("free_analyses_used").eq("user_id", userId).single();
    if (error) throw new Error("Could not read trial credit for refund");
    if (!data.free_analyses_used) return;
    const result = await db.from("subscriptions").update({ free_analyses_used: data.free_analyses_used - 1 })
      .eq("user_id", userId).eq("free_analyses_used", data.free_analyses_used).select("user_id");
    if (result.error) throw new Error("Could not refund trial credit");
    if (result.data?.length) return;
  }
  throw new Error("Trial credit refund contention");
}
