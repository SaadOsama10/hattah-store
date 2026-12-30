// Database rows -> what the layouts need. Prices follow the site's own rules (src/lib/supabase/types.ts).
import { readFileSync } from "node:fs";
const raw = JSON.parse(readFileSync(new URL("./raw.json", import.meta.url), "utf8"));
const SITE = "https://hattahstore.com";
const slug = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/g, "") || "product";
export const T = { ar: { from: "يبدأ من", por: "السعر عند الطلب" }, en: { from: "From", por: "Price on request" }, tr: { from: "Başlangıç", por: "Fiyat sorunuz" } };
export function product(id8, lang = "ar") {
  const p = raw.products.find((x) => x.id.startsWith(id8));
  if (!p) throw new Error(`product ${id8} is no longer in the store`);
  const q = [...p.product_quantities].sort((a, b) => a.sort_order - b.sort_order), prices = q.map((x) => +x.price);
  const base = +p.price;
  return { id: id8, name: p[`name_${lang}`].trim().replace(/ (?=[–-] )/g, "\u00a0"), url: `${SITE}/${lang}/product/${slug(p.name_en)}-${id8}`, por: !!p.price_on_request, from: new Set(prices).size > 1,
    price: p.price_on_request ? null : prices.length ? Math.min(...prices) : base, sizes: p.product_sizes.map((s) => s.label), options: q.map((x) => ({ label: x[`label_${lang}`], price: +x.price })) };
}
export const sections = (lang = "ar") => raw.categories.filter((c) => !c.parent_key).map((c) => { const keys = new Set([c.key, ...raw.categories.filter((x) => x.parent_key === c.key).map((x) => x.key)]); return { key: c.key, name: c[`label_${lang}`], url: `${SITE}/${lang}/category/${c.key}`, count: raw.products.filter((p) => keys.has(p.category)).length }; });
