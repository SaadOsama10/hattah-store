import "server-only";
import { getServiceSupabaseClient } from "@/lib/supabase/service";
import { effectivePrice } from "@/lib/supabase/types";
import { absoluteUrl } from "@/lib/site";
import { productSlug } from "@/lib/slug";
import { moneyIn as money } from "@/lib/bot/guard";
import { shortNames, type ListGroup } from "@/lib/bot/sections";
import type { BotSettings, SectionInfo } from "@/lib/bot/types";

type Lang = "ar" | "en" | "tr";

interface Row {
  id: string;
  name_ar: string;
  name_en: string;
  name_tr: string;
  description_ar: string | null;
  description_en: string | null;
  description_tr: string | null;
  category: string;
  price: number;
  sale_price: number | null;
  price_on_request: boolean | null;
  product_sizes: { label: string }[];
  product_colors: { label_ar: string; label_en: string; label_tr: string }[];
  product_quantities: { label_ar: string; label_en: string; label_tr: string; price: number }[];
  bot_questions?: { question: string; answer: string | null; for_store: boolean }[];
  bot_product_terms?: Terms | Terms[] | null;
}
type Terms = { terms: string; photo: string };
/** What the price check needs to know about a product the model was shown. */
export interface Shown {
  words: string[]; // its name in the three languages
  forKids: boolean;
  prices: number[];
  urls: string[];
}

const SELECT =
  "id, name_ar, name_en, name_tr, description_ar, description_en, description_tr, category, price, sale_price, price_on_request, product_sizes(label, sort_order), product_colors(label_ar, label_en, label_tr, sort_order), product_quantities(label_ar, label_en, label_tr, price, sort_order), bot_questions(question, answer, for_store), bot_product_terms(terms, photo)";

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

/* ───────────── finding a product by however the customer calls it ───────────── */

const BROKEN_PLURALS: Record<string, string> = {
  اثواب: "ثوب", اتواب: "ثوب", ثياب: "ثوب", تياب: "ثوب", توب: "ثوب", thob: "ثوب", thobe: "ثوب", toub: "ثوب", الواح: "لوحه", شنط: "حقيبه", شنطه: "حقيبه", حقائب: "حقيبه", حقايب: "حقيبه",
  قلايد: "قلاده", سلاسل: "قلاده", اساور: "سوار", مرايا: "مراه", مرايه: "مراه", كتب: "كتاب", فواصل: "فاصل", كفيه: "كوفيه", كفيات: "كوفيه", تابلوه: "لوحه", براويز: "برواز", فستان: "ثوب", فساتين: "ثوب",
};
const FILLER = new Set(["اشي", "شي", "اشياء", "اشوف", "شوف", "حابب", "حابه", "عنا", "عندك", "هاد", "هاي", "يا", "لو", "سمحت", "منتج", "منتجات", "عن", "مع", "او", "و", "var", "mı", "bir", "for", "with", "and", "ve", "icin"]);

/** One spelling for the singular, the plural and the "ه" ending: هودي/هوديات، شال/شالات، لوحه/لوحات. */
const stem = (w: string) => (w.length >= 5 ? w.replace(/(?:ات|تين)$/, "") : w).replace(/(?<=.{3})ه$/, "");
/** Without its long vowels: خارطه and خريطه are the same word. */
const bones = (w: string) => w[0] + stem(w).slice(1).replace(/[اويء]/g, "");

/** Letters to add, drop, change or swap to turn one word into the other; gives up above `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    [before, row] = [row, next];
  }
  return row[b.length];
}

/** How surely two words are the same one, 0 to 1. */
function sameWord(a: string, b: string): number {
  if (a === b || stem(a) === stem(b)) return 1;
  const [x, y] = [stem(a), stem(b)];
  if (/[\u0600-\u06FF]/.test(x) !== /[\u0600-\u06FF]/.test(y)) return 0;
  if (bones(a).length >= 3 && bones(a) === bones(b)) return 0.9;
  const short = Math.min(x.length, y.length);
  if (short >= 4 && (x.startsWith(y) || y.startsWith(x))) return 0.8;
  if (short >= 7 && distance(x, y, 2) <= 2) return 0.7;
  if (short >= 5 && distance(x, y, 1) <= 1) return 0.75;
  if (short === 4 && distance(x, y, 1) <= 1) return 0.5;
  return 0;
}

const searchWords = (q: string) => [...new Set(tokens(q).map((w) => BROKEN_PLURALS[w] ?? w).filter((w) => !FILLER.has(w)))];
const textWords = (s: string) => fold(s).split(" ").map((w) => w.replace(/^(?:وال|بال|لل|ال)(?=.{3,})/, "")).map((w) => BROKEN_PLURALS[w] ?? SYNONYMS[w] ?? w);

export interface Entry {
  fields: [text: string, weight: number][];
}
/**
 * Scores every entry against several wordings of the same request, 0 to 1. A word counts more the fewer products
 * carry it ("بطيخ" says more than "فلسطين"), and more in the name than in the description.
 */
export function rank(queries: string[], entries: Entry[]): number[] {
  const indexed = entries.map((e) => {
    const words = new Map<string, number>();
    for (const [text, weight] of e.fields) for (const w of textWords(text)) if (w && (words.get(w) ?? 0) < weight) words.set(w, weight);
    return words;
  });
  const vocabulary = new Set(indexed.flatMap((m) => [...m.keys()]));
  const perQuery = queries.map(searchWords).filter((q) => q.length).map((query) => {
    const hits = query.map((q) => {
      const alike = [...vocabulary].map((w) => [w, sameWord(q, w)] as const).filter(([, s]) => s > 0);
      const scores = indexed.map((m) => alike.reduce((best, [w, s]) => Math.max(best, s * (m.get(w) ?? 0)), 0));
      return { scores, weight: Math.log(1 + entries.length / Math.max(1, scores.filter((s) => s >= 0.45).length)) };
    });
    const total = hits.reduce((n, h) => n + h.weight, 0);
    return entries.map((_, i) => hits.reduce((n, h) => n + h.weight * h.scores[i], 0) / total);
  });
  const useful = perQuery.filter((scores) => Math.max(...scores) >= WEAK); // a wording that finds nothing takes nothing away
  const counted = useful.length ? useful : perQuery;
  return entries.map((_, i) => (counted.length ? counted.reduce((n, q) => n + q[i], 0) / counted.length : 0));
}
export const WEAK = 0.4;

const termsOf = (p: Row): Terms | undefined => (Array.isArray(p.bot_product_terms) ? p.bot_product_terms[0] : (p.bot_product_terms ?? undefined));

/* ───────────── whole categories ───────────── */

interface Category {
  key: string;
  label_ar: string;
  label_en: string;
  label_tr: string;
  parent_key: string | null;
  sort_order: number;
}
const labelOf = (x: { label_ar: string; label_en: string; label_tr: string }, lang: Lang) => (lang === "tr" ? x.label_tr : lang === "en" ? x.label_en : x.label_ar) || x.label_ar;
const nameOf = (p: Row, lang: Lang) => (lang === "tr" ? p.name_tr : lang === "en" ? p.name_en : p.name_ar) || p.name_ar;
const isForKids = (p: Row) => KIDS_RE.test(fold(`${p.name_ar} ${p.name_en} ${p.name_tr}`));

/** Products called by one of these words; the category's own label counts only when no product name has the word. */
function named(rows: Row[], words: string[], labels: Map<string, string>): Row[] {
  const wanted = words.map(searchWords).filter((w) => w.length);
  const holds = (text: string) => {
    const have = textWords(text).flatMap((w) => (w.length > 4 && w[0] === "و" ? [w, w.slice(1)] : [w])); // "برواز ولوحة"
    return wanted.some((ws) => ws.every((w) => have.some((h) => sameWord(w, h) >= 0.9)));
  };
  const byName = rows.filter((p) => holds(`${p.name_ar} ${p.name_en} ${p.name_tr}`));
  return byName.length ? byName : rows.filter((p) => holds(labels.get(p.category) ?? ""));
}
const entryWords = (e: SectionInfo) => [e.name, ...e.words.split(/[,،\n]+/)].map((w) => w.trim()).filter(Boolean);
/** product id → the owner's entry about its category */
function entriesOf(rows: Row[], labels: Map<string, string>, settings: BotSettings): Map<string, SectionInfo> {
  const out = new Map<string, SectionInfo>();
  for (const e of settings.section_info) for (const p of named(rows, entryWords(e), labels)) if (!out.has(p.id)) out.set(p.id, e);
  return out;
}
const rowPrices = (p: Row) => (p.product_quantities?.length ? p.product_quantities.map((o) => Number(o.price)) : [effectivePrice(Number(p.price), p.sale_price === null ? null : Number(p.sale_price))]);
/** The owner's entry states other prices than the product does: the entry wins, the product's own number is dropped. */
function overruled(p: Row, entry: SectionInfo | undefined): boolean {
  const stated = entry ? money(entry.info) : [];
  return stated.length > 0 && !p.price_on_request && rowPrices(p).some((n) => !stated.includes(n));
}
const offerStands = (entry: SectionInfo | undefined, s: BotSettings) => !entry || !money(entry.info).length || money(entry.info).includes(Number(s.offer_price));

/** The offer of the settings, unless the owner's entry for the same kind of product states other prices. */
export const offerRuns = (s: BotSettings) =>
  s.offer_enabled && s.section_info.every((e) => offerStands(e, s) || !entryWords(e).some((w) => searchWords(w).length && searchWords(w).every((x) => textWords(s.offer_name).some((y) => sameWord(x, y) >= 0.9))));

/** Each line of an entry is checked like a product: its price has to stand next to its own words. */
function shownEntry(e: SectionInfo): Shown[] {
  const words = textWords(entryWords(e).join(" ")).filter((w) => w.length >= 3);
  return e.info.split("\n").filter((l) => money(l).length).map((l) => ({
    words: [...new Set([...words, ...textWords(l).filter((w) => w.length >= 3 && !/\d|^ليره$/.test(w))])], forKids: KIDS_RE.test(fold(l)), prices: money(l), urls: [],
  }));
}
const distinct = (entries: (SectionInfo | undefined)[]) => [...new Set(entries.filter((e): e is SectionInfo => !!e))];

async function loadCatalog() {
  const supabase = getServiceSupabaseClient();
  const [products, categories] = await Promise.all([
    supabase.from("products").select(SELECT).order("name_ar").abortSignal(AbortSignal.timeout(8000)),
    supabase.from("categories").select("key, label_ar, label_en, label_tr, parent_key, sort_order").order("sort_order").abortSignal(AbortSignal.timeout(8000)),
  ]);
  if (products.error) throw new Error(`db: ${products.error.message}`);
  if (categories.error) throw new Error(`db: ${categories.error.message}`);
  const all = categories.data as Category[];
  const own = (c?: Category) => (c ? `${c.label_ar} ${c.label_en} ${c.label_tr}` : "");
  // With the main category's label: "أكل" finds the dishes and the sweets.
  const labels = new Map(all.map((c) => [c.key, `${own(c)} ${own(all.find((x) => x.key === c.parent_key))}`.trim()]));
  return { rows: products.data as unknown as Row[], categories: all, labels };
}

/** The store's categories that hold products: their keys for the model, and the main ones by name for the customer. */
export async function mainSections() {
  const supabase = getServiceSupabaseClient();
  const [products, categories] = await Promise.all([
    supabase.from("products").select("category").abortSignal(AbortSignal.timeout(8000)),
    supabase.from("categories").select("key, label_ar, label_en, label_tr, parent_key, sort_order").order("sort_order").abortSignal(AbortSignal.timeout(8000)),
  ]);
  if (products.error) throw new Error(`db: ${products.error.message}`);
  if (categories.error) throw new Error(`db: ${categories.error.message}`);
  const used = new Set(products.data.map((p) => p.category as string));
  const all = categories.data as Category[];
  const filled = all.filter((c) => used.has(c.key) || all.some((x) => x.parent_key === c.key && used.has(x.key)));
  const main = filled.filter((c) => !c.parent_key);
  return {
    names: { ar: main.map((c) => c.label_ar), tr: main.map((c) => c.label_tr), en: main.map((c) => c.label_en) },
    section: `## أقسام المتجر (المفتاح بين قوسين لخانة section)\n${main.map((c) => `- ${c.label_ar} (${c.key}): ${filled.filter((x) => x.parent_key === c.key).map((x) => `${x.label_ar} (${x.key})`).join("، ")}`).join("\n")}`,
  };
}

/** True when one of the customer's words is the name of something in the store, whatever else the message says. */
export async function namesSomething(text: string): Promise<boolean> {
  const { rows, labels } = await loadCatalog();
  return tokens(text).some((w) => w.length >= 3 && !FILLER.has(w) && named(rows, [w], labels).length > 0);
}

export interface SectionList {
  groups: ListGroup[]; // what the code writes; empty when the owner's entry says it all
  entries: SectionInfo[];
  products: string[]; // names, for the model only
  shown: Shown[];
}
/** Everything in a category, or everything called by a word ("كيك"), ready to be written out. Null when nothing matches. */
export async function listSection(q: { section: string; words: string[]; audience: "all" | "adults" | "kids" }, lang: Lang, settings: BotSettings): Promise<SectionList | null> {
  const { rows, categories, labels } = await loadCatalog();
  const inside = new Set([q.section, ...categories.filter((c) => c.parent_key === q.section).map((c) => c.key)]);
  const pool = categories.some((c) => c.key === q.section) ? rows.filter((p) => inside.has(p.category)) : rows;
  let hits = q.words.length ? named(pool, q.words, labels) : pool === rows ? [] : pool;
  if (!hits.length && pool !== rows && q.words.length) hits = named(rows, q.words, labels); // right word, wrong category
  const sided = q.audience === "all" ? hits : hits.filter((p) => isForKids(p) === (q.audience === "kids"));
  if (sided.length) hits = sided;
  if (!hits.length) return null;
  const covered = entriesOf(rows, labels, settings);
  const entries = distinct(hits.map((p) => covered.get(p.id)));
  return { ...toList(hits.filter((p) => !covered.has(p.id)), categories, covered, lang, settings), entries, products: shortNames(hits.map((p) => nameOf(p, lang))), shown: [...hits.filter((p) => !covered.has(p.id)).map((p) => shownOf(p, settings, undefined)), ...entries.flatMap(shownEntry)] };
}

function toList(items: Row[], categories: Category[], covered: Map<string, SectionInfo>, lang: Lang, s: BotSettings): { groups: ListGroup[] } {
  const keys = categories.map((c) => c.key).filter((k) => items.some((p) => p.category === k));
  return {
    groups: keys.map((key) => {
      const group = items.filter((p) => p.category === key);
      const names = shortNames(group.map((p) => nameOf(p, lang)));
      return {
        title: labelOf(categories.find((c) => c.key === key)!, lang),
        items: group.map((p, i) => {
          const offer = s.offer_enabled && s.offer_product_ids.includes(p.id) && offerStands(covered.get(p.id), s);
          return {
            name: names[i],
            prices: p.price_on_request ? [] : p.product_quantities?.length
              ? p.product_quantities.map((o) => ({ label: labelOf(o, lang), price: Number(o.price) })).sort((a, b) => a.price - b.price)
              : [{ label: "", price: rowPrices(p)[0] }],
            ...(offer ? { note: lang === "ar" ? `وعليه ${s.offer_name} بـ${Number(s.offer_price)} ليرة` : lang === "tr" ? `kampanya: ${Number(s.offer_price)} TL` : `offer: ${Number(s.offer_price)} TL` } : {}),
          };
        }),
      };
    }),
  };
}

export async function searchProducts(queries: string[], lang: Lang, settings: BotSettings) {
  const { rows, labels } = await loadCatalog();
  const covered = entriesOf(rows, labels, settings);
  const scores = rank(queries, rows.map((p) => ({
    fields: [
      [`${p.name_ar} ${p.name_en} ${p.name_tr}`, 1],
      [termsOf(p)?.terms ?? "", 0.9],
      [labels.get(p.category) ?? "", 0.6],
      [termsOf(p)?.photo ?? "", 0.6],
      [`${p.description_ar ?? ""} ${p.description_en ?? ""} ${p.description_tr ?? ""}`, 0.4],
    ],
  })));
  const scored = rows.map((p, i) => ({ p, score: scores[i] })).filter((x) => x.score > 0.15).sort((a, b) => b.score - a.score);
  const best = scored[0]?.score ?? 0;
  const clear = best >= WEAK;
  const hits = clear ? scored.filter((x) => x.score >= best * 0.8) : scored.slice(0, 3);
  const shown = hits.slice(0, 8);
  const entries = distinct(shown.map(({ p }) => covered.get(p.id)));
  return {
    result: {
      match: !clear
        ? "weak: ولا واحد أكيد. شوف all_names: إذا في اسم بينطبق عليه المعنى ابحث عنه، وإلا اسأل الزبون"
        : hits.length === 1 || best >= scored[1].score * 1.25 ? "one: الأول هو الأقرب" : "several: كذا منتج قريب",
      found: hits.length,
      ...(hits.length > shown.length ? { more: "في أكتر من هيك: إذا السؤال عام عن النوع، نادِ list_section" } : {}),
      ...(entries.length ? { section_info: entries.map((e) => ({ section: e.name, info: e.info })) } : {}),
      products: shown.map(({ p }) => ({ ...describe(p, lang, settings, covered.get(p.id)), ...(termsOf(p)?.photo ? { looks: termsOf(p)!.photo } : {}) })),
      ...(clear ? {} : { all_names: rows.map((p) => p.name_ar) }),
    },
    shown: [...shown.map(({ p }) => shownOf(p, settings, covered.get(p.id))), ...entries.flatMap(shownEntry)],
  };
}

function shownOf(p: Row, s: BotSettings, entry: SectionInfo | undefined): Shown {
  const names = `${p.name_ar} ${p.name_en} ${p.name_tr}`;
  const prices = p.price_on_request ? [] : overruled(p, entry) ? money(entry!.info) : rowPrices(p);
  return {
    words: textWords(names).filter((w) => w.length >= 3 && !/^(?:فلسطين|palestin|filistin)/.test(w)),
    forKids: KIDS_RE.test(fold(names)),
    prices: s.offer_enabled && s.offer_product_ids.includes(p.id) && offerStands(entry, s) ? [...prices, Number(s.offer_price)] : prices,
    urls: (["ar", "tr", "en"] as const).map((l) => absoluteUrl(`/${l}/product/${productSlug(p)}`)),
  };
}
const KIDS_RE = /اطفال|طفل|ولاد|بنات|صغار|cocuk|kids?\b|child|girl|\bkiz/;

/** A price written next to another product's name or link, or next to no name at all; null when all are in place. */
export function misplacedPrice(reply: string, shown: Shown[], moneyIn: (s: string) => number[]): string | null {
  const urls = (reply.match(/https?:\/\/[^\s<>"'،)]+/g) ?? []).map((u) => u.replace(/[.,!؟?]+$/, ""));
  const text = reply.replace(/https?:\/\/\S+/g, " ");
  const known = moneyIn(text).filter((n) => shown.some((p) => p.prices.includes(n)));
  if (!known.length) return null;
  const linked = shown.filter((p) => p.urls.some((u) => urls.includes(u)));
  if (urls.length === 1 && linked.length && !known.some((n) => linked.some((p) => p.prices.includes(n)))) return "السعر المكتوب مش سعر المنتج اللي حطيت رابطه.";
  const overlap = (words: string[], p: Shown) => new Set(p.words.filter((w) => words.some((x) => sameWord(x, w) >= 0.9)).map(stem)).size;
  const all = textWords(text);
  for (const n of known) {
    const holders = shown.filter((p) => p.prices.includes(n));
    if (!holders.some((p) => overlap(all, p) > 0)) return `ذكرت السعر ${n} بدون اسم المنتج. اكتب اسمه مع السعر.`;
    if (holders.every((p) => p.forKids) && !KIDS_RE.test(fold(text))) return `السعر ${n} لقطعة أطفال. وضّح إنها للأطفال.`;
  }
  for (const part of text.split(/[\n؛;.!؟?]+/)) {
    const amounts = moneyIn(part).filter((n) => known.includes(n));
    if (amounts.length !== 1) continue;
    const words = textWords(part);
    const top = Math.max(...shown.map((p) => overlap(words, p)));
    if (top >= 2 && !shown.some((p) => p.prices.includes(amounts[0]) && overlap(words, p) >= top - (linked.length ? 1 : 0))) return `السعر ${amounts[0]} مش سعر المنتج المذكور معه.`;
  }
  return null;
}

/** Products already known by id (from a story, post or ad), read fresh from the database, in the given order. */
export async function productsById(ids: string[], settings: BotSettings) {
  if (!ids.length) return [];
  const { rows, categories, labels } = await loadCatalog();
  const covered = entriesOf(rows, labels, settings);
  return ids.flatMap((id) => rows.filter((r) => r.id === id)).map((p) => ({
    id: p.id,
    shown: [shownOf(p, settings, covered.get(p.id)), ...(covered.has(p.id) ? shownEntry(covered.get(p.id)!) : [])],
    entry: covered.get(p.id),
    overruled: overruled(p, covered.get(p.id)),
    list: (lang: Lang) => toList([p], categories, covered, lang, settings).groups[0],
    facts: { ...describe(p, "ar", settings, covered.get(p.id)), name_tr: p.name_tr, name_en: p.name_en, url_tr: absoluteUrl(`/tr/product/${productSlug(p)}`), url_en: absoluteUrl(`/en/product/${productSlug(p)}`) },
  }));
}

/** Facts only. A price-on-request product carries no number at all, so the model has nothing to quote. */
function describe(p: Row, lang: Lang, s: BotSettings, entry: SectionInfo | undefined) {
  const label = (x: { label_ar: string; label_en: string; label_tr: string }) =>
    (lang === "tr" ? x.label_tr : lang === "en" ? x.label_en : x.label_ar) || x.label_ar;
  const inOffer = s.offer_enabled && s.offer_product_ids.includes(p.id) && offerStands(entry, s);
  const price = effectivePrice(Number(p.price), p.sale_price === null ? null : Number(p.sale_price));
  const options = [...(p.product_quantities ?? [])];
  const notes = (p.bot_questions ?? []).filter((q) => q.answer && !q.for_store).map((q) => ({ question: q.question, answer: q.answer }));
  return {
    name: (lang === "tr" ? p.name_tr : lang === "en" ? p.name_en : p.name_ar) || p.name_ar,
    ...(p.price_on_request
      ? { price: "السعر حسب الطلب: لا يوجد رقم" }
      : overruled(p, entry)
        ? { price: "من section_info" }
      : options.length
        ? { options: options.map((o) => ({ option: label(o), price_try: Number(o.price) })) }
        : { price_try: price }),
    ...(inOffer ? { offer: { name: s.offer_name, price_try: Number(s.offer_price), applies_to: s.offer_details } } : {}),
    // A missing detail is left out and named here, without wording the model could repeat to the customer.
    ...(p.product_sizes?.length ? { sizes: p.product_sizes.map((x) => x.label) } : {}),
    ...(p.product_colors?.length ? { colors: p.product_colors.map(label) } : {}),
    ask_team_for: [...(p.product_sizes?.length ? [] : ["sizes"]), ...(p.product_colors?.length ? [] : ["colors"]), "material", "care", "dimensions", ...(p.product_sizes?.length ? [] : ["stock"])],
    ...(notes.length ? { confirmed_by_owner: notes } : {}),
    url: absoluteUrl(`/${lang}/product/${productSlug(p)}`),
  };
}
