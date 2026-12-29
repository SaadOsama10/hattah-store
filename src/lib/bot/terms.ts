import "server-only";
import { createHash } from "crypto";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { look, type Part } from "@/lib/bot/media";
import { istanbulDay } from "@/lib/bot/types";

interface Product {
  id: string;
  name_ar: string;
  name_en: string;
  name_tr: string;
  description_ar: string | null;
  category: string;
  product_images: { image_url: string; sort_order: number }[];
}
const PER_TICK = 20;
const list = (description: string) => ({ type: "array", items: { type: "string" }, description });
const SHAPE = {
  photo: { type: "string", description: "شو ظاهر بالصور بسطر واحد بالعربي: نوع القطعة، لونها، والرسمة والرموز اللي عليها. بدون خامة أو مقاس أو سعر، وبدون وصف أشخاص" },
  arabic: list("15 لـ25 كلمة أو عبارة قصيرة ممكن زبون يكتبها بدل الاسم: عامية فلسطينية، مرادفات للنوع، مفرد وجمع، الرسمة أو اللون أو الرمز الظاهر، والكلام المكتوب عليه"),
  arabizi: list("5 لـ10 طرق لكتابتها بالعربي بحروف إنجليزية، مثل shal, hodi, 5are6a"),
  turkish: list("5 لـ10 كلمات بالتركي"),
  english: list("5 لـ10 كلمات بالإنجليزي"),
  gift: list("لمين بتنفع هدية وبأي مناسبة، 2 لـ5 كلمات بالعربي"),
};

/**
 * Writes the other names of products that have none yet, or that changed since. Runs with the social cron, so a new
 * product gets them within minutes. Stops at half the day's budget: the rest is for customers.
 */
export async function refreshTerms(): Promise<void> {
  try {
    const db = getServiceSupabaseClient();
    const [products, terms, settings, usage] = await Promise.all([
      db.from("products").select("id, name_ar, name_en, name_tr, description_ar, category, product_images(image_url, sort_order)"),
      db.from("bot_product_terms").select("product_id, source_hash"),
      db.from("bot_settings").select("enabled, daily_budget_usd").eq("id", 1).single(),
      db.from("bot_usage").select("cost_usd").eq("day", istanbulDay()).maybeSingle(),
    ]);
    for (const r of [products, terms, settings, usage]) if (r.error) throw new Error(r.error.message);
    if (!settings.data!.enabled || Number(usage.data?.cost_usd ?? 0) >= Number(settings.data!.daily_budget_usd) / 2) return;
    const have = new Map(terms.data!.map((t) => [t.product_id as string, t.source_hash as string]));
    const pending = (products.data as Product[])
      .map((p) => {
        const photos = [...p.product_images].sort((a, b) => a.sort_order - b.sort_order).slice(0, 3).map((x) => x.image_url);
        const facts = `الاسم: ${p.name_ar}\n${p.name_en}\n${p.name_tr}\nالفئة: ${p.category}\nالوصف: ${(p.description_ar ?? "").slice(0, 700)}`;
        return { id: p.id, photos, facts, hash: createHash("sha256").update(facts + photos.join()).digest("hex").slice(0, 32) };
      })
      .filter((p) => have.get(p.id) !== p.hash)
      .slice(0, PER_TICK);
    const results = await Promise.allSettled(pending.map(async (p) => {
      const t = await describe(p.facts, p.photos);
      const words = [...new Set([...t.arabic, ...t.arabizi, ...t.turkish, ...t.english, ...t.gift].map((w) => w.trim()).filter(Boolean))];
      const { error } = await db.from("bot_product_terms").upsert({ product_id: p.id, terms: words.join("، ").slice(0, 3000), photo: t.photo.replace(/\s+/g, " ").trim().slice(0, 300), source_hash: p.hash, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
    }));
    for (const r of results) if (r.status === "rejected") console.error("[ig-bot] terms:", (r.reason as Error).message);
  } catch (e) {
    console.error("[ig-bot] terms:", (e as Error).message);
  }
}

type Seen = { photo: string } & Record<"arabic" | "arabizi" | "turkish" | "english" | "gift", string[]>;
async function describe(facts: string, photos: string[]): Promise<Seen> {
  const ask = (images: string[]) =>
    look<Seen>(
      "منتج من متجر حَطّة الفلسطيني، ومعه صوره. اكتب كيف ممكن زبون يسميه وهو مش عارف اسمه، عشان نلاقيه بالبحث. اكتب بس اللي بينطبق على هالمنتج نفسه، مش على منتجات تانية.",
      [{ type: "input_text", text: facts }, ...images.map((image_url): Part => ({ type: "input_image", image_url, detail: "low" }))],
      SHAPE
    );
  try {
    return await ask(photos);
  } catch (e) {
    if (!photos.length || !/OpenAI 400/.test((e as Error).message)) throw e;
    return await ask([]); // a picture OpenAI cannot open
  }
}
