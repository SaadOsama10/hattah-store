// Checks every reply in code before it is sent: the prompt asks, this enforces.

const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
const CURRENCY = "(?:₺|tl\\b|try\\b|lira|ليرة|ليره|ليرات|دولار|\\$|usd|€|يورو)";

export function moneyIn(text: string): number[] {
  const t = digits(text).toLowerCase().replace(/(\d)[.,](?=\d{3}\b)/g, "$1");
  const out: number[] = [];
  for (const m of t.matchAll(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${CURRENCY}|${CURRENCY}\\s*(\\d+(?:[.,]\\d+)?)`, "g"))) {
    out.push(Number((m[1] ?? m[2]).replace(",", ".")));
  }
  return out;
}

const BIDI_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
export const stripBidi = (s: string) => s.replace(BIDI_RE, "");

/** Phone numbers read left to right inside Arabic text: isolated (LRI…PDI), with LRM for apps that ignore isolates. */
export const ltrPhones = (text: string) =>
  stripBidi(text).replace(/(https?:\/\/\S+)|\+?\d[\d ]{8,}\d/g, (m, url) => (url ? m : `\u2066\u200E${m}\u200E\u2069`));

const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"'،)]+/gi;
const EMOJI_RE = /\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*/gu;
export const MAX_BYTES = 950; // Instagram rejects a text over 1000 bytes; Arabic letters take 2.

export const byteLength = (s: string) => new TextEncoder().encode(s).length;

/** Every number the model was given by a tool (or the offer) this turn: the only prices it may quote. */
export function collectNumbers(value: unknown, into: Set<number>) {
  if (typeof value === "number") into.add(value);
  else if (Array.isArray(value)) value.forEach((v) => collectNumbers(v, into));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collectNumbers(v, into));
}

// Promises of a refund, an exchange or compensation, in the three languages.
const PROMISE_RE =
  /(?:رح|راح|ح)\s*(?:نرجع|ترجع|يرجع|نبدل|نعوض)|(?:ب|م)?نرج[ّ]?عل[كه]|(?:ب|م)نبد[ّ]?ل|(?:ب|م)?نعو[ّ]?ض|تعويض|\brefund|\bcompensat|\breplacement|we(?:'ll| will) replace|para(?:nızı)? iade|iade ede(?:ce|ri)|iadenizi|telafi|değiştirece|değiştiriri/i;

export interface Allowed {
  numbers: Set<number>; // prices from the tools
  urls: Set<string>;
  source: string; // everything the model was given: other numbers (grams, pieces, phone) must appear in it
}

/** Returns what is wrong with the reply (fed back to the model for one retry), or null. */
export function violation(reply: string, allowed: Allowed, budgetBytes: number): string | null {
  const bad = moneyIn(reply).find((n) => !allowed.numbers.has(n));
  if (bad !== undefined) return `ذكرت سعر ${bad} وهو غير موجود في نتائج الأدوات. ابحث بالأداة أو قل إنك بتتأكد منها عالواتساب.`;
  const plain = digits(reply.replace(URL_RE, " ")).replace(/\+?\d[\d ]{9,}/g, " ");
  const stray = (plain.match(/\d+/g) ?? []).find((n) => Number(n) >= 50 && !allowed.numbers.has(Number(n)) && !digits(allowed.source).includes(n));
  if (stray) return `الرقم ${stray} غير موجود في نتائج الأدوات أو معلومات المتجر.`;
  if (PROMISE_RE.test(reply)) return "ممنوع توعد باسترجاع أو تبديل أو تعويض، ولا تذكره كأنه رح يصير. اعتذر واحكي إن الفريق بيتابع معه عالواتساب.";
  if (/\d+\s*[%٪]|[%٪]\s*\d+|yüzde\s*\d+/i.test(digits(reply))) return "ممنوع ذكر أي نسبة خصم.";
  if (/مجان|ببلاش|\bfree (?:shipping|delivery|of charge)|\bfor free\b|ücretsiz|bedava/i.test(reply)) return "ممنوع ذكر كلمة مجاني أو ما يشبهها بأي لغة.";
  for (const u of reply.match(URL_RE) ?? []) {
    const url = u.replace(/[.,!؟?]+$/, "");
    if (!allowed.urls.has(url)) return `الرابط ${url} غير موجود في نتائج الأدوات.`;
  }
  if (byteLength(reply) > budgetBytes) return "الرد طويل. اختصره إلى سطرين أو ثلاثة.";
  return null;
}

/** At most `max` emoji, no markdown, no blank lines. */
export function tidy(reply: string, max: number): string {
  let n = 0;
  return reply
    .replace(EMOJI_RE, (e) => (++n <= max ? e : ""))
    .replace(/\*\*|__|`/g, "")
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1 $2")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{2,}/g, "\n")
    .trim();
}
