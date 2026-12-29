import { timingSafeEqual } from "crypto";
import { after } from "next/server";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { linkNewPosts } from "@/lib/bot/media";
import { refreshTerms } from "@/lib/bot/terms";
import { activeRunInfo, dispatchWorkflow, hasActiveRun, recentFailureStreak } from "@/lib/github-dispatch";

export const dynamic = "force-dynamic";
export const maxDuration = 90; // linkNewPosts may look at one picture after the response

/**
 * Reliable trigger for the social pipeline. Supabase pg_cron calls this every 5 minutes
 * (GitHub's own `schedule` trigger is throttled/skipped on quiet repos). It never publishes
 * itself — it only wakes the GitHub workflows when there is work to do:
 *   • approved posts that are due        → social-publish.yml
 *   • tomorrow has no posts after 03:00  → social-generate.yml (mode=daily: text via the OpenAI Batch API)
 *   • an OpenAI batch is pending         → social-collect.yml (renders when the batch is done; falls back to normal calls at 07:00 Istanbul)
 * Double-publishing is impossible: publish.ts takes an atomic 'publishing' lock per post, and the
 * workflows share a concurrency group, so overlapping triggers (this + GitHub's cron) are safe.
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  after(linkNewPosts);
  after(refreshTerms); // search words for new or edited products

  const supabase = getServiceSupabaseClient();
  const { data: settings } = await supabase.from("social_settings").select("enabled, auto_approve").eq("id", 1).single();
  // Heartbeat: lets /admin/social say when the trigger last ran and what it did (the late-posts warning reads it).
  const beat = (note: string, dispatched = false) =>
    supabase
      .from("social_settings")
      .update({ last_tick_at: new Date().toISOString(), last_tick_note: note, ...(dispatched ? { last_dispatch_at: new Date().toISOString() } : {}) })
      .eq("id", 1);
  if (!settings?.enabled) {
    await beat("النظام متوقف");
    return Response.json({ ok: true, enabled: false });
  }

  const actions: string[] = [];
  const now = new Date();

  // 1) due posts → publish workflow
  const statuses = settings.auto_approve ? ["approved", "draft"] : ["approved"];
  const { count: due } = await supabase
    .from("social_posts")
    .select("id", { count: "exact", head: true })
    .in("status", statuses)
    .not("image_url", "is", null)
    .lte("scheduled_at", now.toISOString())
    .gte("scheduled_at", new Date(now.getTime() - 12 * 3600e3).toISOString());
  let note = (due ?? 0) > 0 ? "" : "لا منشورات مستحقة";
  let dispatched = false;
  const publishRun = (due ?? 0) > 0 ? await activeRunInfo("social-publish.yml") : null;
  if ((due ?? 0) > 0 && publishRun?.active) note = `${due} مستحق، تشغيل نشر جارٍ على GitHub`;
  if ((due ?? 0) > 0 && !publishRun?.active) {
    if (publishRun?.staleMinutes) actions.push(`ignored a zombie publish run (${publishRun.staleMinutes} min old)`);
    // Circuit breaker: after N failed runs in a row wait 10·2^(N-1) min (max 60) before retrying, so an outage
    // sends a handful of emails instead of one every 5 minutes; the first failure is retried at once.
    const { failures, lastAt } = await recentFailureStreak("social-publish.yml");
    const waitMs = failures <= 1 ? 0 : Math.min(60, 10 * 2 ** (failures - 2)) * 60e3;
    if (failures >= 3) {
      await supabase.from("social_settings").update({ last_error: `CI: workflow social-publish فشل ${failures} مرات متتالية (راجع GitHub Actions)` }).eq("id", 1);
    }
    if (lastAt !== null && now.getTime() - lastAt < waitMs) {
      const wait = Math.ceil((waitMs - (now.getTime() - lastAt)) / 60e3);
      actions.push(`publish backoff (${failures} failures, retry in ${wait} min)`);
      note = `انتظار بعد ${failures} تشغيلات فاشلة على GitHub (إعادة المحاولة بعد ${wait} دقيقة)`;
    } else {
      await dispatchWorkflow("social-publish.yml", {});
      actions.push(`publish (${due} due${failures ? `, after ${failures} failed runs` : ""})`);
      note = `أُطلق تشغيل النشر (${due} مستحق)`;
      dispatched = true;
    }
  }

  // 2) tomorrow's posts missing after 03:00 Istanbul → generate workflow
  const istanbul = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", hour12: false }).format(now);
  if (Number(istanbul) >= 3) {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(now);
    const tomorrowStart = new Date(new Date(`${today}T00:00:00+03:00`).getTime() + 86400e3);
    const { count: planned } = await supabase
      .from("social_posts")
      .select("id", { count: "exact", head: true })
      .gte("scheduled_at", tomorrowStart.toISOString())
      .lt("scheduled_at", new Date(tomorrowStart.getTime() + 86400e3).toISOString())
      .neq("status", "skipped");
    if ((planned ?? 0) === 0 && !(await hasActiveRun("social-generate.yml"))) {
      await dispatchWorkflow("social-generate.yml", { mode: "daily" });
      actions.push("generate tomorrow (batch)");
    }
  }

  // 3) a submitted OpenAI batch: check on it every ~12 minutes (not before 10 minutes after submission)
  const { data: pending } = await supabase.from("social_batches").select("created_at, last_checked_at").eq("status", "submitted").order("created_at").limit(1);
  if (pending?.length) {
    const age = now.getTime() - new Date(pending[0].created_at).getTime();
    const sinceCheck = pending[0].last_checked_at ? now.getTime() - new Date(pending[0].last_checked_at).getTime() : Infinity;
    if (age > 10 * 60e3 && sinceCheck > 12 * 60e3 && !(await hasActiveRun("social-collect.yml")) && !(await hasActiveRun("social-generate.yml"))) {
      await dispatchWorkflow("social-collect.yml", {});
      actions.push("collect batch");
    }
  }

  await beat(note || "تم", dispatched);
  return Response.json({ ok: true, actions });
}

export const GET = handle;
export const POST = handle;
