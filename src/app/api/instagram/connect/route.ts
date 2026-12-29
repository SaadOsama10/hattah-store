import { isAdminAuthenticated } from "@/lib/admin-auth";
import { connectionStatus, connectWebhook, liveStoryIds, messageFields, quotedMessage, repliedStoryId } from "@/lib/bot/meta";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { seePhotos } from "@/lib/bot/customer-media";
import { loadSettings } from "@/lib/bot/engine";
import { download } from "@/lib/bot/media";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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

/** Runs the last picture customers sent through recognition again: product names only, nothing is stored or sent. */
async function lastPhoto() {
  const db = getServiceSupabaseClient();
  const { data } = await db.from("bot_messages").select("mid").eq("source", "customer").eq("kind", "attachment").order("id", { ascending: false }).limit(1).maybeSingle();
  const message = data?.mid ? await quotedMessage(data.mid) : null;
  const image = await download(message?.image);
  const seen = await seePhotos([image], null, await loadSettings());
  const { data: products } = await db.from("products").select("name_ar").in("id", seen.product_ids ?? []);
  return { found: !!message, ...(message || !data?.mid ? {} : { fields: await messageFields(data.mid) }), attachments: message?.shape, host: message?.image ? new URL(message.image).hostname : null, downloaded: !!image, result: seen.media_key, products: products?.map((p) => p.name_ar) };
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
// GET ?check=photo: recognition of the last customer picture.
const CHECKS: Record<string, () => Promise<unknown>> = { stories: storyLinks, photo: lastPhoto };
export const GET = (request: Request) => run(CHECKS[new URL(request.url).searchParams.get("check") ?? ""] ?? connectionStatus);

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
