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
  notes: string; // the owner's own answers: what they state may be repeated as it is
  source: string; // everything the model was given: other numbers (grams, pieces, phone) must appear in it
}

// Ways of telling a customer "I don't know" or "we don't have it", in the three languages (Arabic after plain()).
const NOT = "(?<!\\p{L})(?:ما|مش|مو|لا|لم|غير|ليس|ليست|بدون)";
const DONT_KNOW = [
  `${NOT} ?(?:عم )?(?:ب|بن|ن|ا|ت)?(?:عرف|عارف)`,
  "(?<!\\p{L})(?:ب|بن)?عرفش",
  `${NOT} (?:هو |هي |كتير |حاليا |هلا )?(?:ال)?(?:موجود|مكتوب|مذكور|محدد|مدون|مسجل|معروف|متوفر|متاح|مبين|موضح|متاكد)`,
  "(?<!\\p{L})(?:ما|مش|مو|لا|ليس|ليست)(?: ?في| ?فيش| يوجد| توجد)? (?:عنا|عندنا|عندي|لدي|لدينا|معي)(?!\\p{L})",
  "(?<!\\p{L})(?:لا يوجد|لا توجد|ما في|مافي|ما فيه|مفيش|بدون)[^.!؟\\n]{0,20}(?:معلوم|تفاصيل|تفصيل|جواب|فكره|بيانات)",
  `${NOT} (?:ب|بن|ن|ا)?(?:قدر|ستطيع|ست?طيع|قادر)\\p{L}*[^.!؟\\n]{0,15}(?:جاوب|رد|فيدك|حدد|اكد|عطيك|ساعد|حكيلك|احكي|عرف)`,
  "(?<!\\p{L})(?:ما|لا) (?:ب|بن|ن)?بيع",
  `${NOT} [^.!؟\\n]{0,20}(?:ضمن|تشكيلتنا|منتجاتنا|بضاعتنا|نبيع)|(?:خارج|برا) (?:تشكيلتنا|منتجاتنا)`,
  "\\b(?:not|isn't|aren't) (?:\\w+ )?(?:part of|among|in|something|one of) (?:our|we|what we)\\b",
  "معلوم\\p{L}* ناقص",
  `الداتابيس|قاعد[هة] البيانات|${NOT}[^.!؟\\n]{0,30}(?:الموقع|موقعنا)|(?:الموقع|موقعنا)[^.!؟\\n]{0,20} (?:ما|مش|غير) `,
  "\\b(?:do not|don't|didn't|did not) (?:\\w+ )?(?:know|have|carry|sell|stock|offer|see|find)\\b|\\bnot sure\\b|\\bunsure\\b|\\bno (?:\\w+ )?(?:info|information|details?|data|idea)\\b",
  "\\b(?:not|isn't|aren't|wasn't) (?:\\w+ )?(?:available|listed|mentioned|specified|stated|known|provided|in stock|on (?:the|our) (?:site|website))\\b|\\b(?:unavailable|out of stock|database|unlisted)\\b",
  "\\b(?:can't|cannot|can not|couldn't|could not|unable to) (?:\\w+ )?(?:answer|say|tell|confirm|provide|find|help|verify|give)\\b",
  "bilmiyor|bilemiyor|emin değil|belirtilme|belirtilmi[yş]or|yer almıyor|yer almamakta|yazmıyor|yazılı değil|mevcut değil|bulunmuyor|bulunmamakta|bulamad|belli değil|satmıyoruz|veritaban",
  "(?:cevap|yanıt|bilgi)\\p{L}* (?:veremi|veremem|verem)|yanıtlayam|cevaplayam|söyleyem|paylaşam|teyit edem",
  "(?:bilgi|detay|ürün|model|elim|biz|site|stok|mağaza|saat)\\p{L}*[^.!?\\n]{0,30}(?<!\\p{L})(?:yok|değil)(?!\\p{L})",
].map((p) => new RegExp(p, "giu"));

// The bot does nothing after its reply: it never promises to check, ask or come back, and never names a source.
const EMPTY_PROMISE = [
  "(?<!\\p{L})و?ب(?:ساعد|جاوب|عطي)ك[^.!؟\\n]{0,12} (?:هناك|عالواتس)\\p{L}*", // the team is there, not the bot
  "(?<!\\p{L})(?:رح |راح |ح)?(?:ب|ا)?تاكد(?:لك|لكم)?(?!\\p{L})|(?<!\\p{L})(?:بتتاكد|منتاكد|بنتاكد|لنتاكد|لاتاكد)",
  "(?<!\\p{L})(?:و)?(?:برجع|بارجع|برد|بشوف|بحكي|بخبر|بسال|بستفسر|بعرف|بفحص|بشيك|حشوف|حسال|حرجع|حخبر)(?:لك|لكم|ك|كم|هم|لكياها)?(?!\\p{L})",
  "(?<!\\p{L})(?:رح|راح) ا(?!ل)\\p{L}+|(?<!\\p{L})(?:خليني|خلينا) (?:ا|ن)(?:تاكد|شوف|سال|فحص)",
  "(?<!\\p{L})(?:استني|استنا|استناني|استنانا|انتظر|انتظرني|انتظرنا)(?!\\p{L})|(?<!\\p{L})(?:لحظه|لحظات|دقيقه|ثانيه|ثواني) (?:بس|شوي|لو|و?ب)",
  "(?<!\\p{L})(?:رح |راح )?(?:بن|بي|ن|ي)(?:رجعلك|ردلك|رد عليك|تواصل معك|تواصلو معك|تواصلوا معك|تصل فيك|تصل بك|خبرك)",
  "(?<!\\p{L})(?:حسب|بحسب|وفق) (?:ال)?(?:موقع|موقعنا|بيانات|معلومات|مكتوب|معروض|مذكور)|(?:معروض|مكتوب|مذكور|ظاهر|موجود|محدد|مبين|متوفر)\\p{L}* (?:عنا |عندنا )?(?:عال|بال|علي ال|ع ال|في ال|ب|علي |ع)موقع|(?<!\\p{L})مكتوبه? (?:ان|عنه ان)",
  "\\b(?:i|we)(?:'ll| will|'m going to|'re going to| am going to| can) (?:\\w+ )?(?:check|ask|find out|get back|let you know|look into|verify|contact you|confirm)\\b|\\bget back to you\\b|\\blet me (?:check|ask|confirm|see|find)\\b|\\b(?:hold on|one moment|just a (?:moment|minute|second)|wait a|please wait)\\b",
  "\\baccording to (?:the|our)\\b|\\b(?:listed|shown|stated|mentioned|written|displayed|available) on (?:the|our) (?:web ?)?(?:site|page)\\b",
  "kontrol ed(?:ip|ece|eyim)|teyit ed(?:ip|ece|eyim)|öğrenip|soraca[ğg]ım|sorayım|sorup|(?:size|geri) (?:geri )?dön(?:ece|üş|er)|haber ver(?:ece|ir|eyim)|bakayım|bakaca[ğg]ım|bakıp|bekleyin|bekler misiniz|bir (?:dakika|saniye)",
  "site\\p{L}* (?:göre|yazan|yazdığı|belirtilen|görünen|listelenen)|(?:web )?sitemizde|sitede|doğrulayam|onaylayam|emin olam",
].map((p) => new RegExp(p, "giu"));

const plain = (s: string) =>
  stripBidi(s).replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[’‘`]/g, "'").replace(/[ \t]+/g, " ");

/** The first "I don't know" wording in a reply, or null. Something the owner wrote that way is a fact, not a gap. */
export function dontKnow(reply: string, notes = ""): string | null {
  const said = plain(reply.replace(URL_RE, " "));
  const owner = plain(notes);
  for (const re of DONT_KNOW) for (const m of said.matchAll(re)) if (!owner.includes(m[0].trim())) return m[0].trim();
  return null;
}

/** A promise that the bot will do something later, or a source given as the reason; null when there is none. */
export function emptyPromise(reply: string, notes = ""): string | null {
  const said = plain(reply.replace(URL_RE, " "));
  const owner = plain(notes);
  for (const re of EMPTY_PROMISE) for (const m of said.matchAll(re)) if (!owner.includes(m[0].trim())) return m[0].trim();
  return null;
}

/** Returns what is wrong with the reply (fed back to the model for one retry), or null. */
export function violation(reply: string, allowed: Allowed, budgetBytes: number): string | null {
  const bad = moneyIn(reply).find((n) => !allowed.numbers.has(n));
  if (bad !== undefined) return `ذكرت سعر ${bad} وهو غير موجود في نتائج الأدوات. ابحث بالأداة، أو خلي الزبون يبعتلنا عالواتساب وفريقنا بيعطيه السعر.`;
  const rest = digits(reply.replace(URL_RE, " ")).replace(/\+?\d[\d ]{9,}/g, " ");
  const stray = (rest.match(/\d+/g) ?? []).find((n) => Number(n) >= 50 && !allowed.numbers.has(Number(n)) && !digits(allowed.source).includes(n));
  if (stray) return `الرقم ${stray} غير موجود في نتائج الأدوات أو معلومات المتجر.`;
  if (PROMISE_RE.test(reply)) return "ممنوع توعد باسترجاع أو تبديل أو تعويض، ولا تذكره كأنه رح يصير. اعتذر واحكي إن الفريق بيتابع معه عالواتساب.";
  const percents = (s: string) => [...digits(s).matchAll(/(\d+)\s*[%٪]|[%٪]\s*(\d+)|yüzde\s*(\d+)/gi)].map((m) => m[1] ?? m[2] ?? m[3]);
  const stated = percents(allowed.notes); // "100% cotton"
  if (percents(reply).some((p) => !stated.includes(p))) return "ممنوع ذكر أي نسبة خصم.";
  if (/مجان|ببلاش|\bfree (?:shipping|delivery|of charge)|\bfor free\b|ücretsiz|bedava/i.test(reply)) return "ممنوع ذكر كلمة مجاني أو ما يشبهها بأي لغة.";
  for (const u of reply.match(URL_RE) ?? []) {
    const url = u.replace(/[.,!؟?]+$/, "");
    if (!allowed.urls.has(url)) return `الرابط ${url} غير موجود في نتائج الأدوات.`;
  }
  const gap = dontKnow(reply, allowed.notes);
  if (gap) return `فيه عبارة ممنوعة: «${gap}». لا تحكي إنك ما بتعرف أو إن الإشي مش موجود، ولا تذكر الموقع كسبب. جاوب اللي بتعرفه، وحوّل الباقي بلباقة عالواتساب، واكتب التفصيل الناقص بخانة missing.`;
  const promise = emptyPromise(reply, allowed.notes);
  if (promise) return `فيه صيغة ممنوعة: «${promise}». إنت ما بترجع للزبون وما بتعمل إشي بعد الرد، وما بتذكر الموقع. احكي المعلومة مباشرة، والناقص: الزبون بيبعتلنا عالواتساب وفريقنا بيجاوبه هناك.`;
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
