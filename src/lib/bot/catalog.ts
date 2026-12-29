import "server-only";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { effectivePrice } from "@/lib/supabase/types";
import { absoluteUrl } from "@/lib/site";
import { productSlug } from "@/lib/slug";
import type { BotSettings } from "@/lib/bot/types";

type Lang = "ar" | "en" | "tr";

interface Row {
  id: string;
  name_ar: string;
  name_en: string;
  name_tr: string;
  category: string;
  price: number;
  sale_price: number | null;
  price_on_request: boolean | null;
  product_sizes: { label: string }[];
  product_colors: { label_ar: string; label_en: string; label_tr: string }[];
  product_quantities: { label_ar: string; label_en: string; label_tr: string; price: number }[];
  bot_questions?: { question: string; answer: string | null; for_store: boolean }[];
}

const SELECT =
  "id, name_ar, name_en, name_tr, category, price, sale_price, price_on_request, product_sizes(label, sort_order), product_colors(label_ar, label_en, label_tr, sort_order), product_quantities(label_ar, label_en, label_tr, price, sort_order), bot_questions(question, answer, for_store)";

/** Folds Arabic spelling variants and Turkish letters so "الهودي للأطفال" finds "هودي ... للأطفال". */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ı/g, "i")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u0653-\u0655]/g, "") // the last three: hamza split off ئ and ؤ
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Everyday words → the word used in product names.
const SYNONYMS: Record<string, string> = {
  ولاد: "اطفال", اولاد: "اطفال", ولد: "اطفال", طفل: "اطفال", صغار: "اطفال", بيبي: "اطفال", kid: "اطفال", kids: "اطفال", child: "اطفال", children: "اطفال", cocuk: "اطفال",
  حيط: "حايط", حيطان: "حايط", جدار: "حايط", wall: "حايط", duvar: "حايط",
  هوديز: "هودي", هوديات: "هودي", كبوت: "هودي", hoodies: "هودي", hoodie: "هودي", kapusonlu: "هودي",
  بلوزه: "تيشيرت", بلايز: "تيشيرت", تيشرت: "تيشيرت", تشيرت: "تيشيرت", كنزه: "سويت",
  كوفيه: "كوفيه", حطه: "كوفيه", كيك: "كيكه", كعكه: "كيكه", سنسال: "قلاده", سلسله: "قلاده", عقد: "قلاده", اسواره: "سوار", دوالي: "دوالي",
};
const STOP = new Set(["بكم", "كم", "سعر", "السعر", "بدي", "في", "من", "على", "عندكم", "شو", "هل", "the", "a", "of", "for", "price", "ne", "kadar", "var", "mi"]);

export function tokens(q: string): string[] {
  return fold(q)
    .split(" ")
    .map((w) => w.replace(/^(?:وال|بال|لل|ال)(?=.{3,})/, ""))
    .map((w) => SYNONYMS[w] ?? w)
    .filter((w) => w.length >= 2 && !STOP.has(w));
}

export async function searchProducts(query: string, lang: Lang, settings: BotSettings) {
  const supabase = getServiceSupabaseClient();
  const [products, categories] = await Promise.all([
    supabase.from("products").select(SELECT).abortSignal(AbortSignal.timeout(8000)),
    supabase.from("categories").select("key, label_ar, label_en, label_tr").abortSignal(AbortSignal.timeout(8000)),
  ]);
  if (products.error) throw new Error(`db: ${products.error.message}`);
  if (categories.error) throw new Error(`db: ${categories.error.message}`);
  const labels = new Map(categories.data.map((c) => [c.key as string, `${c.label_ar} ${c.label_en} ${c.label_tr}`]));

  const words = [...new Set(tokens(query))];
  const scored = (products.data as unknown as Row[])
    .map((p) => {
      const name = fold(`${p.name_ar} ${p.name_en} ${p.name_tr}`);
      const extra = fold(labels.get(p.category) ?? "");
      return { p, score: words.reduce((n, w) => n + (name.includes(w) ? 2 : extra.includes(w) ? 1 : 0), 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const best = scored[0]?.score ?? 0;
  const hits = scored.filter((x) => x.score >= best * 0.7);
  return {
    found: hits.length,
    shown: Math.min(hits.length, 8),
    products: hits.slice(0, 8).map(({ p }) => describe(p, lang, settings)),
    ...(hits.length === 0 ? { categories_we_sell: categories.data.map((c) => c.label_ar) } : {}),
  };
}

/** Products already known by id (from a story, post or ad), read fresh from the database, in the given order. */
export async function productsById(ids: string[], settings: BotSettings) {
  if (!ids.length) return [];
  const { data, error } = await getServiceSupabaseClient().from("products").select(SELECT).in("id", ids).abortSignal(AbortSignal.timeout(8000));
  if (error) throw new Error(`db: ${error.message}`);
  const rows = data as unknown as Row[];
  return ids.flatMap((id) => rows.filter((r) => r.id === id)).map((p) => ({
    id: p.id,
    facts: { ...describe(p, "ar", settings), name_tr: p.name_tr, name_en: p.name_en, url_tr: absoluteUrl(`/tr/product/${productSlug(p)}`), url_en: absoluteUrl(`/en/product/${productSlug(p)}`) },
  }));
}

/** Facts only. A price-on-request product carries no number at all, so the model has nothing to quote. */
function describe(p: Row, lang: Lang, s: BotSettings) {
  const label = (x: { label_ar: string; label_en: string; label_tr: string }) =>
    (lang === "tr" ? x.label_tr : lang === "en" ? x.label_en : x.label_ar) || x.label_ar;
  const inOffer = s.offer_enabled && s.offer_product_ids.includes(p.id);
  const price = effectivePrice(Number(p.price), p.sale_price === null ? null : Number(p.sale_price));
  const options = [...(p.product_quantities ?? [])];
  const notes = (p.bot_questions ?? []).filter((q) => q.answer && !q.for_store).map((q) => ({ question: q.question, answer: q.answer }));
  return {
    name: (lang === "tr" ? p.name_tr : lang === "en" ? p.name_en : p.name_ar) || p.name_ar,
    ...(p.price_on_request
      ? { price: "السعر عند الطلب: لا يوجد سعر، حوّل عالواتساب" }
      : options.length
        ? { options: options.map((o) => ({ option: label(o), price_try: Number(o.price) })) }
        : { price_try: price }),
    ...(inOffer ? { offer: { name: s.offer_name, price_try: Number(s.offer_price), applies_to: s.offer_details } } : {}),
    // A missing detail is left out and named here, without wording the model could repeat to the customer.
    ...(p.product_sizes?.length ? { sizes: p.product_sizes.map((x) => x.label) } : {}),
    ...(p.product_colors?.length ? { colors: p.product_colors.map(label) } : {}),
    ask_team_for: [...(p.product_sizes?.length ? [] : ["sizes"]), ...(p.product_colors?.length ? [] : ["colors"]), "material", "care", "dimensions", "stock"],
    ...(notes.length ? { confirmed_by_owner: notes } : {}),
    url: absoluteUrl(`/${lang}/product/${productSlug(p)}`),
  };
}
