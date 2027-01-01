"use server";

import { assertAdminSession } from "@/lib/admin-auth";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { think } from "@/lib/bot/brain";
import { loadSettings } from "@/lib/bot/engine";
import { hearVoice, seePhotos } from "@/lib/bot/customer-media";
import { isEmojiOnly, resolveMedia } from "@/lib/bot/media";
import { repeatedOutgoingTexts } from "@/lib/bot/meta";
import { istanbulDay, type BotConversation, type BotMessage, type BotQuestion, type BotSettings, type BotTurn, type BotUsage, type SectionInfo } from "@/lib/bot/types";

function check(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

async function patchSettings(patch: Partial<BotSettings>) {
  const { error } = await getServiceSupabaseClient().from("bot_settings").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", 1);
  check(error);
}

export type BotQuestionRow = BotQuestion & { product: string | null };

export interface BotDashboard {
  questions: BotQuestionRow[]; // open ones, and the answers the bot uses
  settings: BotSettings;
  conversations: BotConversation[];
  usage: BotUsage[];
  today: string;
  products: { id: string; name_ar: string }[];
  posts: { id: string; label: string }[]; // recent posts, for "as if replying to" in the test box
}

export async function getBotDashboard(): Promise<BotDashboard> {
  await assertAdminSession();
  const db = getServiceSupabaseClient();
  const [settings, conversations, usage, products, posts, questions] = await Promise.all([
    loadSettings(),
    db.from("bot_conversations").select("*").order("complaint_at", { ascending: false, nullsFirst: false }).order("updated_at", { ascending: false }).limit(100),
    db.from("bot_usage").select("*").order("day", { ascending: false }).limit(14),
    db.from("products").select("id, name_ar").order("name_ar"),
    db.from("social_posts").select("ig_media_id, post_type, published_at, products(name_ar)").eq("status", "published").not("ig_media_id", "is", null).order("published_at", { ascending: false }).limit(25),
    db.from("bot_questions").select("*, products(name_ar)").or("status.eq.open,answer.not.is.null").order("times", { ascending: false }).order("last_asked_at", { ascending: false }).limit(300),
  ]);
  check(conversations.error);
  check(usage.error);
  check(products.error);
  check(posts.error);
  check(questions.error);
  return {
    settings,
    questions: (questions.data ?? []).map(({ products: p, ...q }) => ({ ...(q as BotQuestion), product: (p as unknown as { name_ar: string } | null)?.name_ar ?? null })),
    conversations: (conversations.data ?? []) as BotConversation[],
    usage: (usage.data ?? []) as BotUsage[],
    today: istanbulDay(),
    products: products.data ?? [],
    posts: (posts.data ?? []).map((p) => {
      const kind = { story: "ستوري", reel: "ريل", carousel: "كاروسيل", feed: "منشور" }[p.post_type as string] ?? p.post_type;
      const at = new Date(p.published_at as string).toLocaleString("ar-EG-u-nu-latn", { timeZone: "Europe/Istanbul", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
      const product = p.products as unknown as { name_ar: string } | null;
      return { id: p.ig_media_id as string, label: `${kind} ${at}: ${product?.name_ar ?? "أكتر من منتج أو بدون منتج"}` };
    }),
  };
}

export async function getBotMessages(igsid: string): Promise<BotMessage[]> {
  await assertAdminSession();
  const { data, error } = await getServiceSupabaseClient().from("bot_messages").select("*").eq("igsid", igsid).order("sent_at", { ascending: false }).limit(60);
  check(error);
  return ((data ?? []) as BotMessage[]).reverse();
}

export async function setBotEnabled(enabled: boolean): Promise<void> {
  await assertAdminSession();
  await patchSettings({ enabled });
}

export async function setOfferEnabled(offer_enabled: boolean): Promise<void> {
  await assertAdminSession();
  await patchSettings({ offer_enabled });
}

export type BotSettingsInput = Pick<
  BotSettings,
  | "test_mode" | "test_usernames" | "delivery_info" | "payment_info" | "extra_info" | "whatsapp" | "offer_name" | "offer_price"
  | "offer_details" | "offer_product_ids" | "auto_reply_texts" | "daily_reply_limit" | "manual_pause_hours" | "daily_budget_usd"
>;

export async function saveBotSettings(input: BotSettingsInput): Promise<void> {
  await assertAdminSession();
  const whatsapp = input.whatsapp.trim();
  if (whatsapp.replace(/\D/g, "").length < 10) throw new Error("رقم الواتساب غير صالح");
  if (!(input.offer_price > 0)) throw new Error("سعر العرض غير صالح");
  if (!input.offer_name.trim()) throw new Error("اسم العرض مطلوب");
  if (!(input.daily_budget_usd >= 0)) throw new Error("الحد اليومي غير صالح");
  if (!Number.isInteger(input.daily_reply_limit) || input.daily_reply_limit < 1 || input.daily_reply_limit > 100) throw new Error("حد الردود بين 1 و100");
  if (!(input.manual_pause_hours >= 0.5 && input.manual_pause_hours <= 168)) throw new Error("مدة السكوت بين نص ساعة و168 ساعة");
  await patchSettings({
    test_mode: input.test_mode,
    test_usernames: [...new Set(input.test_usernames.map((u) => u.trim().replace(/^@/, "").toLowerCase()).filter(Boolean))],
    delivery_info: input.delivery_info.trim(),
    payment_info: input.payment_info.trim(),
    extra_info: input.extra_info.trim(),
    whatsapp,
    offer_name: input.offer_name.trim(),
    offer_price: input.offer_price,
    offer_details: input.offer_details.trim(),
    offer_product_ids: input.offer_product_ids,
    auto_reply_texts: input.auto_reply_texts.map((t) => t.trim()).filter(Boolean),
    daily_reply_limit: input.daily_reply_limit,
    manual_pause_hours: input.manual_pause_hours,
    daily_budget_usd: input.daily_budget_usd,
  });
}

/** What the bot says about a whole category. Used from the next message on. */
export async function saveSectionInfo(entries: SectionInfo[]): Promise<void> {
  await assertAdminSession();
  const clean = entries.map((e) => ({ name: e.name.trim(), words: e.words.trim(), info: e.info.replace(/\r/g, "").trim() })).filter((e) => e.name || e.info);
  for (const e of clean) {
    if (!e.name || !e.info) throw new Error("كل قسم بده اسم ومعلومات");
    if (e.info.length > 800) throw new Error(`معلومات «${e.name}» طويلة، خليها أقل من 800 حرف`);
  }
  if (clean.some((e) => e.info.split("\n").some((l) => l.length > 400))) throw new Error("في سطر طويل بالمعلومات، قسّمه لسطرين (أقل من 400 حرف بالسطر)");
  if (clean.length > 30) throw new Error("أقصى عدد 30 قسم");
  await patchSettings({ section_info: clean });
}

/** "active" also clears a manual pause, so the bot answers this customer's next message. */
export async function setConversationStatus(igsid: string, status: "active" | "stopped"): Promise<void> {
  await assertAdminSession();
  const { error } = await getServiceSupabaseClient()
    .from("bot_conversations")
    .update({ status, ...(status === "active" ? { paused_until: null, unknown_streak: 0 } : {}), updated_at: new Date().toISOString() })
    .eq("igsid", igsid);
  check(error);
}

export async function clearComplaint(igsid: string): Promise<void> {
  await assertAdminSession();
  const { error } = await getServiceSupabaseClient().from("bot_conversations").update({ complaint_at: null, complaint_reason: null }).eq("igsid", igsid);
  check(error);
}

/** Saves what the owner wrote; the bot reads it from the next message on. */
export async function answerBotQuestion(id: number, answer: string, forStore: boolean): Promise<void> {
  await assertAdminSession();
  const text = answer.trim();
  if (!text) throw new Error("اكتب الجواب أول");
  if (text.length > 600) throw new Error("الجواب طويل، خليه أقل من 600 حرف");
  const { error } = await getServiceSupabaseClient().from("bot_questions").update({ answer: text, for_store: forStore, status: "done", closed_at: new Date().toISOString() }).eq("id", id);
  check(error);
}

/** Closed without teaching the bot anything. On an answered question this also makes the bot forget the answer. */
export async function closeBotQuestion(id: number): Promise<void> {
  await assertAdminSession();
  const { error } = await getServiceSupabaseClient().from("bot_questions").update({ status: "done", answer: null, closed_at: new Date().toISOString() }).eq("id", id);
  check(error);
}

export async function clearBotError(): Promise<void> {
  await assertAdminSession();
  await patchSettings({ last_error: null, last_error_at: null });
}

/** Reads a picture or voice file for the test box, as if a customer sent it. The file is not saved. */
export async function tryBotFile(form: FormData) {
  await assertAdminSession();
  try {
    const file = form.get("file") as File;
    const text = String(form.get("text") ?? "").trim().slice(0, 1000) || null;
    if (!(file instanceof File) || file.size > 8e6) throw new Error("الملف أكبر من 8 ميغا");
    const settings = await loadSettings();
    const seen = file.type.startsWith("image/")
      ? await seePhotos([`data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`], text, settings)
      : await hearVoice(file, settings);
    return { ok: true as const, turn: { source: "customer" as const, kind: "attachment" as const, ...seen } };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }
}

/** The bot's real reply to a typed message. Nothing is sent to Instagram or saved, but the OpenAI cost counts. */
export async function tryBotReply(turns: BotTurn[]) { // media_key = the post a turn pretends to reply to
  await assertAdminSession();
  try {
    const settings = await loadSettings();
    const clean = await Promise.all(
      turns.slice(-12).map(async (t) => {
        if (/^(?:photo|voice)/.test(t.media_key ?? "")) return { ...t, text: t.text?.slice(0, 1000) ?? null }; // already read by tryBotFile
        const turn = { source: t.source, kind: "text" as const, text: (t.text ?? "").slice(0, 1000), context: null };
        if (!t.media_key || !/^\d+$/.test(t.media_key)) return turn;
        const origin = "رد على ستوري من حساب المتجر";
        const { productIds, note } = await resolveMedia({ origin, key: t.media_key, ids: [t.media_key] }, settings);
        return { ...turn, context: [origin, note].filter(Boolean).join("، "), media_key: t.media_key, product_ids: productIds };
      })
    );
    const last = turns.at(-1);
    if (last?.media_key && !/^(?:photo|voice)/.test(last.media_key) && isEmojiOnly(last.text)) return { ok: true as const, reply: { action: "skip" as const, parts: [] as string[], reason: "تفاعل إيموجي على ستوري", knew: true, missing: [], costUsd: 0 } };
    return { ok: true as const, reply: await think(clean, settings, clean.some((t) => t.source === "bot" && t.text !== "—")) };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }
}

export async function suggestAutoReplies() {
  await assertAdminSession();
  try {
    return { ok: true as const, texts: await repeatedOutgoingTexts() };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }
}
