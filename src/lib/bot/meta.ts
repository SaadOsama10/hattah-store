import "server-only";
import { createHmac, timingSafeEqual } from "crypto";

// Instagram DMs use their own token (IG_BOT_TOKEN). The publishing token (META_ACCESS_TOKEN) is never touched here.
const GRAPH = () => `${process.env.BOT_GRAPH_BASE || "https://graph.facebook.com"}/${process.env.META_GRAPH_VERSION || "v25.0"}`;

function env(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`${name} غير مضبوط في Vercel`);
  return v;
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Derived from the app secret, so there is no extra secret to keep in sync between Meta and Vercel. */
export function verifyToken(): string {
  return createHmac("sha256", env("META_APP_SECRET")).update("ig-bot-webhook-verify").digest("hex");
}

export function isValidSignature(rawBody: string, header: string | null): boolean {
  const expected = `sha256=${createHmac("sha256", env("META_APP_SECRET")).update(rawBody, "utf8").digest("hex")}`;
  return safeEqual(header ?? "", expected);
}

export async function graph<T = Record<string, unknown>>(
  method: "GET" | "POST",
  path: string,
  params: Record<string, string>,
  token: string
): Promise<T> {
  const url = new URL(`${GRAPH()}/${path}`);
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) (method === "GET" ? url.searchParams : body).set(k, v);
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    body: method === "POST" ? body : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error ?? {};
    throw new Error(`Meta: ${e.message ?? res.statusText} (code ${e.code ?? res.status}${e.error_subcode ? `/${e.error_subcode}` : ""})`);
  }
  return json as T;
}

/** The Page token behind the bot token: Instagram messaging endpoints hang off the Page. */
export async function botPageToken(): Promise<string> {
  const r = await graph<{ access_token?: string }>("GET", env("META_PAGE_ID"), { fields: "access_token" }, env("IG_BOT_TOKEN"));
  if (!r.access_token) throw new Error("Meta لم يُرجع توكن الصفحة (تحقّق من صلاحيات IG_BOT_TOKEN)");
  return r.access_token;
}

export async function sendInstagramText(recipientId: string, text: string): Promise<string | null> {
  const r = await graph<{ message_id?: string }>(
    "POST",
    `${env("META_PAGE_ID")}/messages`,
    { recipient: JSON.stringify({ id: recipientId }), message: JSON.stringify({ text }), messaging_type: "RESPONSE" },
    await botPageToken()
  );
  return r.message_id ?? null;
}

/** Username of whoever sent a message. Null when Meta does not return it. */
export async function senderUsername(mid: string): Promise<string | null> {
  try {
    const r = await graph<{ from?: { username?: string } }>("GET", mid, { fields: "from" }, await botPageToken());
    return r.from?.username?.toLowerCase() ?? null;
  } catch (e) {
    console.warn("[ig-bot] username lookup:", (e as Error).message);
    return null;
  }
}

/** Link, caption and a still picture of one of the store's stories or posts. Null when Meta does not return it. */
export async function mediaDetails(id: string): Promise<{ permalink?: string; caption?: string; image?: string } | null> {
  try {
    const m = await graph<{ permalink?: string; caption?: string; media_type?: string; media_url?: string; thumbnail_url?: string }>(
      "GET", id, { fields: "permalink,caption,media_type,media_url,thumbnail_url" }, await botPageToken()
    );
    return { permalink: m.permalink, caption: m.caption, image: m.thumbnail_url ?? (m.media_type === "VIDEO" ? undefined : m.media_url) };
  } catch (e) {
    console.warn("[ig-bot] media lookup:", (e as Error).message);
    return null;
  }
}

/** A message the bot never stored (typed by the owner, or older than the bot). */
export async function quotedMessage(mid: string): Promise<{ text?: string; image?: string; fromStore: boolean } | null> {
  try {
    // One field at a time: Meta refuses the whole request when it refuses one of them.
    const token = await botPageToken();
    const field = <T>(f: string) => graph<T>("GET", mid, { fields: f }, token).catch(() => null);
    const [text, from, files] = await Promise.all([
      graph<{ message?: string }>("GET", mid, { fields: "message" }, token),
      field<{ from?: { id?: string } }>("from"),
      field<{ attachments?: { data?: { image_data?: { url?: string } }[] } }>("attachments"),
    ]);
    return { text: text.message || undefined, image: files?.attachments?.data?.[0]?.image_data?.url, fromStore: from?.from?.id === env("META_IG_USER_ID") };
  } catch (e) {
    console.warn("[ig-bot] quoted message:", (e as Error).message);
    return null;
  }
}

/** Why a message cannot be read back: Meta's answer for each field on its own (field names and errors only). */
export async function messageFields(mid: string): Promise<Record<string, string>> {
  const token = await botPageToken();
  const out: Record<string, string> = {};
  await Promise.all(["message", "from", "attachments", "shares", "story", "is_unsupported"].map(async (f) => {
    out[f] = await graph("GET", mid, { fields: f }, token).then((r) => (r[f] === undefined ? "absent" : typeof r[f] === "boolean" ? String(r[f]) : r[f] === "" ? "empty" : "ok"), (e) => (e as Error).message);
  }));
  return out;
}

/** Ids of the stories live on the account now, and of the stories customers replied to: ids only, no texts. */
export async function liveStoryIds(): Promise<string[]> {
  const r = await graph<{ data?: { id: string }[] }>("GET", `${env("META_IG_USER_ID")}/stories`, { fields: "id" }, await botPageToken());
  return (r.data ?? []).map((s) => s.id);
}
export async function repliedStoryId(mid: string): Promise<string | null> {
  const r = await graph<{ story?: { reply_to?: { id?: string } } }>("GET", mid, { fields: "story" }, await botPageToken());
  return r.story?.reply_to?.id ?? null;
}

/** The store's own texts that went out word for word in several conversations: candidates for automatic replies. */
export async function repeatedOutgoingTexts(): Promise<{ text: string; count: number }[]> {
  const me = env("META_IG_USER_ID");
  const r = await graph<{ data?: { messages?: { data?: { message?: string; from?: { id: string } }[] } }[] }>(
    "GET",
    `${env("META_PAGE_ID")}/conversations`,
    { platform: "instagram", limit: "25", fields: "messages.limit(15){message,from}" },
    await botPageToken()
  );
  const seen = new Map<string, number>();
  for (const c of r.data ?? []) {
    const texts = new Set((c.messages?.data ?? []).filter((m) => m.from?.id === me && m.message?.trim()).map((m) => m.message!.trim()));
    texts.forEach((t) => seen.set(t, (seen.get(t) ?? 0) + 1));
  }
  return [...seen].filter(([, n]) => n >= 2).map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count).slice(0, 15);
}

type AppSubscription = { object: string; active?: boolean; fields?: { name: string }[] };

/**
 * Points the app's Instagram webhook at this site. Safe to repeat.
 * Instagram only: Messenger messages arrive under the "page" object, which is never subscribed here.
 */
export async function connectWebhook(callbackUrl: string) {
  const { app_id: appId } = (
    await graph<{ data: { app_id: string } }>("GET", "debug_token", { input_token: env("IG_BOT_TOKEN") }, env("IG_BOT_TOKEN"))
  ).data;
  const appToken = `${appId}|${env("META_APP_SECRET")}`;
  await graph(
    "POST",
    `${appId}/subscriptions`,
    { object: "instagram", callback_url: callbackUrl, verify_token: verifyToken(), fields: "messages,messaging_postbacks" },
    appToken
  );
  const subs = await graph<{ data?: AppSubscription[] }>("GET", `${appId}/subscriptions`, {}, appToken);
  if (subs.data?.some((s) => s.object === "page")) throw new Error("التطبيق مشترك بأحداث الصفحة (ماسنجر)، أوقفت الربط");

  try {
    await graph("POST", `${env("META_IG_USER_ID")}/subscribed_apps`, { subscribed_fields: "messages,messaging_postbacks" }, env("IG_BOT_TOKEN"));
    return "instagram";
  } catch (e) {
    // Facebook Login setups subscribe through the linked Page; a non-messaging field keeps Messenger out.
    console.warn("[ig-connect] instagram edge:", (e as Error).message);
    await graph("POST", `${env("META_PAGE_ID")}/subscribed_apps`, { subscribed_fields: "name" }, await botPageToken());
    return `page (instagram edge: ${(e as Error).message})`;
  }
}

/** Token scopes and subscription state; never returns a token value. */
export async function connectionStatus() {
  const token = env("IG_BOT_TOKEN");
  const { data } = await graph<{ data: { app_id: string; is_valid: boolean; expires_at?: number; scopes?: string[] } }>(
    "GET", "debug_token", { input_token: token }, token
  );
  const app = await graph<{ data?: AppSubscription[] }>("GET", `${data.app_id}/subscriptions`, {}, `${data.app_id}|${env("META_APP_SECRET")}`);
  const page = await graph<{ data?: { id: string; name?: string; subscribed_fields?: string[] }[] }>("GET", `${env("META_PAGE_ID")}/subscribed_apps`, {}, await botPageToken());
  return {
    valid: data.is_valid,
    neverExpires: data.expires_at === 0,
    scopes: data.scopes ?? [],
    app: (app.data ?? []).map((x) => ({ object: x.object, active: x.active, fields: x.fields?.map((f) => f.name) })),
    page: (page.data ?? []).map((x) => ({ app: x.name, fields: x.subscribed_fields })),
  };
}
