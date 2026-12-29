import { isAdminAuthenticated } from "@/lib/admin-auth";
import { connectionStatus, connectWebhook, liveStoryIds, repliedStoryId } from "@/lib/bot/meta";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Admin only. GET: token scopes + subscription state (never a token value).
// POST ?action=webhook: (re)connect the webhook, Instagram messages only.
async function run(work: () => Promise<unknown>) {
  if (!(await isAdminAuthenticated())) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    return Response.json({ ok: true, result: await work() });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 502 });
  }
}

/** Are the stories live now linked to products, and do the ids customers' replies carry match ours? Counts and ids only. */
async function storyLinks() {
  const db = getServiceSupabaseClient();
  const live = await liveStoryIds();
  const { data: linked } = await db.from("bot_media").select("media_key, product_ids, source").in("media_key", live);
  const { data: replies } = await db.from("bot_messages").select("mid").eq("source", "customer").like("context", "%ستوري%").not("mid", "is", null).order("id", { ascending: false }).limit(5);
  const repliedTo = await Promise.all(
    (replies ?? []).map(async (r) => {
      const id = await repliedStoryId(r.mid as string).catch((e) => `error: ${(e as Error).message}`);
      const { data } = await db.from("bot_media").select("product_ids").eq("media_key", id ?? "").maybeSingle();
      return { id, linkedProducts: data?.product_ids.length ?? null };
    })
  );
  return { live: live.map((id) => ({ id, ...(({ products: linked?.find((l) => l.media_key === id)?.product_ids.length ?? null, source: linked?.find((l) => l.media_key === id)?.source ?? null })) })), repliedTo };
}

// GET ?check=stories: the links above.
export const GET = (request: Request) => run(new URL(request.url).searchParams.get("check") === "stories" ? storyLinks : connectionStatus);

export function POST(request: Request) {
  const action = new URL(request.url).searchParams.get("action");
  if (action === "webhook") {
    return run(async () => {
      const via = await connectWebhook(`${SITE_URL}/api/instagram/webhook`);
      return { via, ...(await connectionStatus()) };
    });
  }
  return Response.json({ error: "unknown action" }, { status: 400 });
}
