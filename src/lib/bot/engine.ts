import "server-only";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { sendInstagramText, senderUsername } from "@/lib/bot/meta";
import { hearVoice, photoFailed, seePhotos, voiceFailed, type Seen } from "@/lib/bot/customer-media";
import { download, fetchMedia, isEmojiOnly, mediaRef, resolveMedia } from "@/lib/bot/media";
import { addressOf } from "@/lib/bot/address";
import { outageText, think } from "@/lib/bot/brain";
import { stripBidi } from "@/lib/bot/guard";
import { istanbulDay, type BotConversation, type BotMessage, type BotSettings } from "@/lib/bot/types";

const HOUR = 3600e3;
const DEBOUNCE_MS = Number(process.env.BOT_DEBOUNCE_MS ?? 8000); // also lets Instagram's automatic reply land first
const AUTO_REPLY_WINDOW_MS = 7000; // measured: automatic replies arrive 2–5 s after the customer's message
const WINDOW_MS = 24 * HOUR; // Instagram's reply window

interface Referral {
  ad_id?: string;
  ads_context_data?: { ad_title?: string; photo_url?: string; video_url?: string; post_id?: string };
}
interface SharePayload {
  url?: string;
  title?: string;
  id?: string | number;
  ig_post_media_id?: string | number;
  reel_video_id?: string | number;
}

export interface IgEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    is_deleted?: boolean;
    is_unsupported?: boolean;
    attachments?: { type?: string; payload?: SharePayload }[];
    referral?: Referral;
    reply_to?: { mid?: string; story?: { id?: string; url?: string; link_sticker_url?: string } };
  };
  postback?: { mid?: string; title?: string; referral?: Referral };
  referral?: Referral;
}

const db = () => getServiceSupabaseClient();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const squash = (s: string | null | undefined) => stripBidi(s ?? "").replace(/\s+/g, " ").trim();
const iso = (ms = Date.now()) => new Date(ms).toISOString();

function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(`db: ${r.error.message}`);
  return r.data;
}

// Last good settings of this instance: the only way to know the bot is on while the database is down.
let cached: { settings: BotSettings; at: number } | null = null;
const outageNotified = new Set<string>();

export async function loadSettings(): Promise<BotSettings> {
  const settings = must(await db().from("bot_settings").select("*").eq("id", 1).single()) as BotSettings;
  cached = { settings, at: Date.now() };
  return settings;
}

export async function handleEvent(e: IgEvent): Promise<void> {
  try {
    if (e.message?.is_echo) await handleEcho(e);
    else await handleInbound(e);
  } catch (err) {
    const message = (err as Error).message;
    console.error("[ig-bot]", message);
    await db().from("bot_settings").update({ last_error: message.slice(0, 500), last_error_at: iso() }).eq("id", 1);
  }
}

/* ───────────── messages sent by the store ───────────── */

/** An echo is ours, an automatic Instagram reply, or the owner typing. Only the last one silences the bot. */
async function handleEcho(e: IgEvent) {
  const settings = await loadSettings();
  if (!settings.enabled) return;
  const igsid = e.recipient?.id;
  const mid = e.message?.mid;
  if (!igsid || !mid) return;
  const text = squash(e.message?.text);
  const at = e.timestamp ?? Date.now();

  const conversation = await getConversation(igsid);
  if (!conversation && settings.test_mode) return; // not a test account
  const recent = conversation
    ? (must(await db().from("bot_messages").select("*").eq("igsid", igsid).order("sent_at", { ascending: false }).limit(20)) as BotMessage[])
    : [];

  // Ours: same id, or (when the echo beats the send response) the same text a moment ago.
  if (recent.some((m) => m.source === "bot" && (m.mid === mid || (squash(m.text) === text && Math.abs(at - Date.parse(m.sent_at)) < 2 * 60e3)))) return;

  const lastCustomer = recent.find((m) => m.source === "customer" && Date.parse(m.sent_at) <= at);
  const rightAfterCustomer = !!lastCustomer && at - Date.parse(lastCustomer.sent_at) < AUTO_REPLY_WINDOW_MS;
  const automatic = rightAfterCustomer || settings.auto_reply_texts.some((t) => squash(t) === text && text !== "");

  if (!conversation) {
    if (automatic) return;
    must(await db().from("bot_conversations").upsert({ igsid }, { onConflict: "igsid", ignoreDuplicates: true }));
  }
  const { error } = await db().from("bot_messages").insert({
    igsid, mid, source: automatic ? "auto" : "manual", text: e.message?.text ?? null, kind: text ? "text" : "attachment", handled: true, sent_at: iso(at),
  });
  if (error?.code === "23505") return;
  if (error) throw new Error(`db: ${error.message}`);
  if (!automatic) {
    // Counted from the owner's last reply, even if Meta delivers an older one late.
    const last = Math.max(at, ...recent.filter((m) => m.source === "manual").map((m) => Date.parse(m.sent_at)));
    must(await db().from("bot_conversations").update({ paused_until: iso(last + Number(settings.manual_pause_hours) * HOUR), updated_at: iso() }).eq("igsid", igsid));
    await dropPending(igsid);
  }
}

/* ───────────── messages from customers ───────────── */

async function handleInbound(e: IgEvent) {
  const igsid = e.sender?.id;
  const mid = e.message?.mid ?? e.postback?.mid;
  const at = e.timestamp ?? Date.now();
  if (!igsid || !mid || e.message?.is_deleted || Date.now() - at > WINDOW_MS) return;
  const attachments = e.message?.attachments ?? [];
  const text = (e.message?.text ?? e.postback?.title ?? "").trim().slice(0, 1000);
  if (!text && attachments.length > 0 && attachments.every((a) => a.type === "story_mention")) return; // a mention is not a question
  const photos = attachments.filter((a) => a.type === "image").map((a) => a.payload?.url);
  const voice = attachments.find((a) => a.type === "audio")?.payload?.url;
  const own = photos.length ? "photo" : voice ? "voice" : null; // the customer's own file says more than what it replies to
  const ref = own ? null : mediaRef(e);
  if (!text && !attachments.length && !e.message?.is_unsupported && !ref) return;

  let settings: BotSettings;
  try {
    settings = await loadSettings();
  } catch (err) {
    await outageWithoutDatabase(igsid);
    throw err;
  }
  if (!settings.enabled) return;

  let conversation = await getConversation(igsid);
  // Test mode: anyone else leaves no trace in the database.
  let username = conversation?.username ?? null;
  if (!username) username = await senderUsername(mid);
  if (settings.test_mode && !(username && settings.test_usernames.includes(username))) return;

  must(await db().from("bot_conversations").upsert({ igsid, username, last_inbound_at: iso(at), updated_at: iso() }, { onConflict: "igsid" }));
  conversation = (await getConversation(igsid))!;
  if (isSilent(conversation)) return; // text of a silenced conversation is not stored

  const context = [
    ref?.origin,
    ref?.caption ? `نصه: «${ref.caption.replace(/\s+/g, " ").slice(0, 120)}»` : "",
  ].filter(Boolean).join("، ");
  const reaction = !!e.message?.reply_to?.story && isEmojiOnly(text); // ❤️ on a story: no reply, but its product is remembered
  const { data: row, error } = await db()
    .from("bot_messages")
    .insert({ igsid, mid, source: "customer", kind: e.postback ? "postback" : text ? "text" : "attachment", text: text || null, context: context || null, media_key: own ?? ref?.key ?? null, handled: reaction, sent_at: iso(at) })
    .select("id")
    .single();
  if (error?.code === "23505") return; // Meta delivered it twice
  if (error) throw new Error(`db: ${error.message}`);

  const recognised = own
    ? (await repliesToday(igsid)) >= settings.daily_reply_limit
      ? db().from("bot_messages").update({ product_ids: [] }).eq("id", row!.id) // no reply will follow, so nothing is sent to OpenAI
      : understand(own, photos, voice, text || null, settings).then(async (seen) => {
          must(await db().from("bot_messages").update(seen).eq("id", row!.id));
        })
    : ref
    ? resolveMedia(ref, settings)
        .catch((err) => {
          console.error("[ig-bot] media:", (err as Error).message); // unknown product: the bot asks
          return { productIds: [], note: null };
        })
        .then(async ({ productIds, note }) => {
          must(await db().from("bot_messages").update({ product_ids: productIds, context: [context, note].filter(Boolean).join("، ") || null }).eq("id", row!.id));
        })
    : null;
  await Promise.all([sleep(DEBOUNCE_MS), recognised]);
  if (reaction) return;
  await waitForMedia(igsid);
  const newest = must(await db().from("bot_messages").select("id").eq("igsid", igsid).eq("source", "customer").eq("handled", false).order("id", { ascending: false }).limit(1));
  if (newest?.[0]?.id !== row!.id) return; // a later message answers for all of them

  if (!(await lock(igsid))) throw new Error("محادثة مشغولة أكثر من 25 ثانية");
  try {
    await answer(igsid);
  } finally {
    await db().from("bot_conversations").update({ lock_until: null }).eq("igsid", igsid);
  }
}

/** Reads a picture or voice message. A failure is remembered as such, and the bot asks the customer instead. */
async function understand(own: "photo" | "voice", photos: (string | undefined)[], voice: string | undefined, text: string | null, settings: BotSettings): Promise<Seen> {
  try {
    const host = (url?: string) => (url && URL.canParse(url) ? new URL(url).hostname : "بدون رابط");
    if (own === "voice") {
      const audio = await fetchMedia(voice);
      if (!audio) throw new Error(`ما نزلت الرسالة الصوتية (${host(voice)})`);
      return await hearVoice(audio, settings);
    }
    const images = await Promise.all(photos.slice(0, 4).map(download));
    if (images.every((x) => x === null)) throw new Error(`ما نزلت صورة الزبون (${host(photos[0])})`);
    return await seePhotos(images, text, settings);
  } catch (err) {
    const message = (err as Error).message;
    console.error("[ig-bot] customer media:", message);
    await db().from("bot_settings").update({ last_error: message.slice(0, 500), last_error_at: iso() }).eq("id", 1);
    return own === "voice" ? voiceFailed : photoFailed(text);
  }
}

/** Pictures sent one after the other are read side by side: wait for all of them (product_ids is null until then). */
async function waitForMedia(igsid: string) {
  for (let i = 0; i < 40; i++) {
    const { count } = await db().from("bot_messages").select("id", { count: "exact", head: true })
      .eq("igsid", igsid).eq("handled", false).not("media_key", "is", null).is("product_ids", null).gte("sent_at", iso(Date.now() - 60e3));
    if (!count) return;
    await sleep(1000);
  }
}

async function repliesToday(igsid: string): Promise<number> {
  const { count } = await db()
    .from("bot_messages").select("id", { count: "exact", head: true })
    .eq("igsid", igsid).eq("source", "bot").is("context", null).gte("sent_at", new Date(`${istanbulDay()}T00:00:00+03:00`).toISOString());
  return count ?? 0;
}

async function answer(igsid: string) {
  const settings = await loadSettings();
  const conversation = await getConversation(igsid);
  if (!settings.enabled || !conversation) return;
  if (isSilent(conversation)) {
    if (conversation.status === "active") await dropPending(igsid); // arrived just as the owner replied
    return;
  }

  const history = (must(
    await db().from("bot_messages").select("*").eq("igsid", igsid).gte("sent_at", iso(Date.now() - 48 * HOUR)).order("sent_at", { ascending: false }).limit(16)
  ) as BotMessage[]).reverse();
  const pending = history.filter((m) => m.source === "customer" && !m.handled);
  if (!pending.length) return;
  const address = addressOf(pending.map((m) => m.text)); // kept for the whole conversation, beyond the messages the model sees
  if (address && address !== conversation.address) {
    must(await db().from("bot_conversations").update({ address }).eq("igsid", igsid));
    conversation.address = address;
  }
  const done = () => db().from("bot_messages").update({ handled: true }).in("id", pending.map((m) => m.id));

  // A canned question (ad / ice breaker) already answered by its canned reply: one answer is enough.
  const autoAfter = history.some((m) => m.source === "auto" && Date.parse(m.sent_at) >= Date.parse(pending[0].sent_at));
  if (autoAfter && pending.every((m) => m.kind === "postback")) return void (await done());

  const day = istanbulDay();
  if ((await repliesToday(igsid)) >= settings.daily_reply_limit) return void (await done());

  const usage = must(await db().from("bot_usage").select("cost_usd").eq("day", day).maybeSingle());
  if (Number(usage?.cost_usd ?? 0) >= Number(settings.daily_budget_usd)) {
    must(await db().from("bot_settings").update({ budget_hit_on: day }).eq("id", 1));
    return;
  }

  let reply;
  try {
    reply = await think(history, settings, conversation.greeted, conversation.address);
  } catch (err) {
    await done();
    await notifyOutage(conversation, settings);
    throw err;
  }

  if (reply.action === "skip") return void (await done());

  // The owner may have answered, or switched the bot off, while the model was writing.
  const [now, live] = await Promise.all([getConversation(igsid), loadSettings()]);
  if (!now || isSilent(now) || !live.enabled) return void (await done());

  const streak = reply.knew ? 0 : conversation.unknown_streak + 1;
  const sentToWhatsApp = reply.action === "handoff" || reply.action === "complaint" || streak >= 2;

  await done(); // before sending: a crash may lose one reply but can never send it twice
  let failed: unknown = null;
  for (const [i, text] of reply.parts.entries()) {
    try {
      await send(igsid, text, i > 0);
    } catch (err) {
      if (i === 0) throw err;
      failed = err; // the customer has the first part: the reply still counts
      break;
    }
  }
  must(
    await db().from("bot_conversations").update({
      greeted: true, unknown_streak: sentToWhatsApp ? 0 : streak, updated_at: iso(),
      ...(sentToWhatsApp ? { handoff_reason: streak >= 2 ? "ما عرف يجاوب مرتين" : reply.reason.slice(0, 120), handoff_at: iso() } : {}),
      ...(reply.action === "complaint" ? { complaint_reason: reply.reason.slice(0, 120), complaint_at: iso() } : {}),
    }).eq("igsid", igsid)
  );
  for (const m of reply.missing) {
    const { error } = await db().rpc("bot_log_question", { p_question: m.question, p_product: m.product, p_same: m.same_as, p_igsid: igsid });
    if (error) throw new Error(`db: ${error.message}`);
  }
  await db().rpc("bot_add_usage", { p_day: day, p_cost: 0, p_calls: 0, p_replies: 1 });
  if (failed) throw failed;
}

/* ───────────── helpers ───────────── */

async function getConversation(igsid: string): Promise<BotConversation | null> {
  return must(await db().from("bot_conversations").select("*").eq("igsid", igsid).maybeSingle()) as BotConversation | null;
}

/** The owner has answered: when the bot comes back it replies to new messages only. */
async function dropPending(igsid: string) {
  must(await db().from("bot_messages").update({ handled: true }).eq("igsid", igsid).eq("source", "customer").eq("handled", false));
}

// Only the stop button or the owner's own reply (for manual_pause_hours) silences a conversation.
const isSilent = (c: BotConversation) => c.status !== "active" || (!!c.paused_until && Date.parse(c.paused_until) > Date.now());

/** One reply at a time per conversation; the lock expires by itself if the function dies. */
async function lock(igsid: string): Promise<boolean> {
  for (let i = 0; i < 13; i++) {
    const got = must(
      await db().from("bot_conversations").update({ lock_until: iso(Date.now() + 90e3) }).eq("igsid", igsid).or(`lock_until.is.null,lock_until.lt.${iso()}`).select("igsid")
    );
    if (got?.length) return true;
    await sleep(2000);
  }
  return false;
}

/** A long answer goes out in parts; the later ones are marked, so they do not count as replies of their own.
 * The row is written first, so the echo of this message is recognised even if it arrives before Meta's response. */
async function send(igsid: string, text: string, continued = false) {
  const row = must(await db().from("bot_messages").insert({ igsid, source: "bot", text, handled: true, context: continued ? "تكملة" : null }).select("id").single())!;
  try {
    const mid = await sendInstagramText(igsid, text);
    if (mid) await db().from("bot_messages").update({ mid }).eq("id", row.id);
  } catch (e) {
    await db().from("bot_messages").delete().eq("id", row.id);
    throw e;
  }
}

/** OpenAI is down: one WhatsApp message per conversation per day. */
async function notifyOutage(c: BotConversation, settings: BotSettings) {
  if (c.failure_notified_at && Date.now() - Date.parse(c.failure_notified_at) < 24 * HOUR) return;
  must(await db().from("bot_conversations").update({ failure_notified_at: iso() }).eq("igsid", c.igsid));
  await send(c.igsid, outageText(settings));
}

/** The database is down: only if this instance saw the bot on for everyone in the last 10 minutes, and once per customer. */
async function outageWithoutDatabase(igsid: string) {
  if (!cached || Date.now() - cached.at > 10 * 60e3 || !cached.settings.enabled || cached.settings.test_mode || outageNotified.has(igsid)) return;
  outageNotified.add(igsid);
  await sendInstagramText(igsid, outageText(cached.settings)).catch((e) => console.error("[ig-bot] outage notice:", (e as Error).message));
}
