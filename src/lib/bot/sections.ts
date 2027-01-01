import { moneyIn, byteLength, MAX_BYTES } from "@/lib/bot/guard";

/* A whole category as messages: every name and price comes from the code, never from the model's own writing. */

export type Lang = "ar" | "en" | "tr";
export interface ListItem {
  name: string;
  prices: { label: string; price: number }[]; // empty = price on request
  note?: string; // a running offer
}
export interface ListGroup {
  title: string;
  items: ListItem[];
}
/** A heading and the lines under it. When a message ends in the middle, the next one starts with the heading again. */
interface Block {
  heads: string[];
  lines: string[];
}

const WORDS = {
  ar: { money: (n: number) => `${n} ليرة`, same: (n: number) => `بـ${n} ليرة:`, request: "السعر حسب الطلب", range: (a: number, b: number) => `من ${a} لـ ${b} ليرة`, comma: "، " },
  tr: { money: (n: number) => `${n} TL`, same: (n: number) => `${n} TL:`, request: "fiyatı siparişe göre değişir", range: (a: number, b: number) => `${a} - ${b} TL`, comma: ", " },
  en: { money: (n: number) => `${n} TL`, same: (n: number) => `${n} TL:`, request: "price depends on the order", range: (a: number, b: number) => `${a} to ${b} TL`, comma: ", " },
};
const SAME_PRICE_FROM = 3; // this many items at one price: the price is said once above them

/** "هودي «خارطة فلسطين» – بتصميم تراثي مميز" → without the tail, unless the tail is what tells it apart. */
export function shortNames(names: string[]): string[] {
  const head = (n: string) => n.split(" – ")[0].trim();
  const heads = names.map(head);
  return names.map((n, i) => {
    const tail = n.slice(heads[i].length).replace(/^\s*–\s*/, "").trim();
    return tail.split(/\s+/).length > 3 && heads.filter((h) => h === heads[i]).length === 1 ? heads[i] : n.trim();
  });
}

function blocksOf(g: ListGroup, lang: Lang, titled: boolean): Block[] {
  const w = WORDS[lang];
  const single = (i: ListItem) => (i.prices.length === 1 && !i.prices[0].label && !i.note ? i.prices[0].price : null);
  const count = (n: number) => g.items.filter((i) => single(i) === n).length;
  const shared = [...new Set(g.items.map(single).filter((n): n is number => n !== null))].filter((n) => count(n) >= SAME_PRICE_FROM);
  const line = (i: ListItem) =>
    `- ${i.name}: ${i.prices.length ? i.prices.map((p) => `${w.money(p.price)}${p.label ? ` (${p.label.replace(/[()]/g, "").trim()})` : ""}`).join(w.comma) : w.request}${i.note ? `${w.comma}${i.note}` : ""}`;
  const title = titled ? [`${g.title}:`] : [];
  const rest = g.items.filter((i) => !shared.includes(single(i) ?? -1));
  const blocks: Block[] = [
    ...(rest.length ? [{ heads: [], lines: rest.map(line) }] : []),
    ...shared.map((n) => ({ heads: [w.same(n)], lines: g.items.filter((i) => single(i) === n).map((i) => `- ${i.name}`) })),
  ];
  if (blocks.length && title.length) {
    // One price for the whole group goes on the title line itself.
    if (blocks.length === 1 && shared.length === 1) blocks[0].heads = [`${g.title} ${w.same(shared[0])}`];
    else blocks.forEach((b) => (b.heads = [...title, ...b.heads]));
  }
  return blocks;
}

/** Fits lines into messages under Instagram's limit, breaking between lines only. */
function pack(blocks: Block[], before: string[], after: string[], wholeGroups = false): string[] {
  const parts: string[][] = [[]];
  let standing: string[] = []; // the headings the next line falls under
  const size = (lines: string[]) => byteLength(lines.join("\n"));
  const add = (line: string, heads: string[] = []) => {
    const now = parts.at(-1)!;
    const same = heads.findIndex((h, i) => h !== standing[i]);
    const fresh = same < 0 ? [] : heads.slice(same);
    if (now.length && size([...now, ...fresh, line]) > MAX_BYTES) parts.push([...heads, line]);
    else now.push(...fresh, line);
    standing = heads;
  };
  before.forEach((l) => add(l));
  blocks.forEach((b, i) => {
    // A category that fits in one message is not cut in two.
    if (wholeGroups && b.heads[0] && b.heads[0] !== blocks[i - 1]?.heads[0]) {
      const group = blocks.filter((x) => x.heads[0] === b.heads[0]).flatMap((x) => [...x.heads, ...x.lines]);
      if (size([...parts.at(-1)!, ...group]) > MAX_BYTES && size(group) <= MAX_BYTES) parts.push([]);
    }
    b.lines.forEach((l) => add(l, b.heads));
  });
  if (after.length) {
    // The closing question and the WhatsApp lines stay together.
    if (size([...parts.at(-1)!, ...after]) <= MAX_BYTES) parts.at(-1)!.push(...after);
    else if (after.length > 1 || !blocks.length) parts.push(after); // a question alone is not worth a message
  }
  return parts.map((p) => p.join("\n")).filter(Boolean);
}

const MAX_PARTS = 3;
/** The messages to send: opening words, the list, then the closing question. At most three. */
export function compose(before: string, groups: ListGroup[], after: string, lang: Lang): string[] {
  const split = (s: string) => s.split("\n").filter((l) => l.trim());
  const blocks = groups.flatMap((g) => blocksOf(g, lang, groups.length > 1));
  const whole = pack(blocks, split(before), split(after), true);
  if (whole.length <= MAX_PARTS) return whole;
  const full = pack(blocks, split(before), split(after));
  if (full.length <= MAX_PARTS) return full;
  // Too much for three messages (several categories at once): what each one holds and its prices.
  const w = WORDS[lang];
  const brief = groups.map((g) => {
    const all = g.items.flatMap((i) => i.prices.map((p) => p.price));
    const [a, b] = [Math.min(...all), Math.max(...all)];
    return `- ${g.title}: ${!all.length ? w.request : a === b ? w.money(a) : w.range(a, b)}`;
  });
  return pack([{ heads: [], lines: brief }], split(before), split(after));
}

/** Every price the list shows. */
export const listPrices = (groups: ListGroup[]) => groups.flatMap((g) => g.items.flatMap((i) => [...i.prices.map((p) => p.price), ...moneyIn(i.note ?? "")]));
