// How the customer is spoken to. Neutral, unless they spoke about themself in a clear form; never guessed from
// a name, a picture or a product.

export type Address = "m" | "f" | null;

const plain = (s: string) =>
  s.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "").replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[^\p{L}\p{N}\n]+/gu, " ").trim();

const any = (words: string) => `(?:${words.trim().split(/\s+/).join("|")})(?!\\p{L})`;
// "أختي حابة" is about someone else: the word must open the message or follow one of these.
const SELF = "(?:^|\\n|(?<!\\p{L})(?:انا|اني|كنت|لاني|والله|بصراحه|صراحه|مرحبا|مراحب|هلا|اهلا|اهلين|هاي|سلام|السلام عليكم|عليكم|الخير|النور|مساكم|لو سمحت|لو سمحتي|لو سمحتو|شكرا|بس|لا|نعم|اه|ايوا|ايوه|حابه|حابب) )";
const I_AM = "(?<!\\p{L})(?:انا|معك|معكم|كوني) ";
const FEELING_M = "حابب مهتم";
const FEELING_F = "حابه مهتمه";
const STATE_M = "محتاج ناوي مستعجل متردد محتار زعلان عارف شايف فاهم متاكد مستني مسافر ساكن جديد جاهز موافق مبسوط";
const STATE_F = "محتاجه ناويه مستعجله متردده محتاره زعلانه عارفه شايفه فاهمه متاكده مستنيه مسافره ساكنه جديده جاهزه موافقه مبسوطه";
const MAN = "شب شاب رجل رجال زلمه ولد ذكر ابو اب اخ";
const WOMAN = "بنت بنوته صبيه فتاه مره امراه ست انثي ام اخت عروس";
const NOT = "(?:مش|مو|ماني|لست|مب) ";
const re = (p: string) => new RegExp(p, "gu");
const SAYS: Record<"m" | "f", RegExp[]> = {
  m: [
    re(`${SELF}(?:كتير |جدا )?${any(FEELING_M)}`),
    re(`(?<!\\p{L})انا (?:كتير |جدا |${NOT})?${any(`${FEELING_M} ${STATE_M}`)}`),
    re(`${I_AM}${any(MAN)}`),
    re(`(?<!\\p{L})انا ${NOT}${any(WOMAN)}`),
    re(`(?<!\\p{L})(?:احكي|حاكيني|احكو|خاطبني|خاطبيني)[^\\n]{0,12} (?:ك|زي |متل )?${any(MAN)}`),
  ],
  f: [
    re(`${SELF}(?:كتير |جدا )?${any(FEELING_F)}`),
    re(`(?<!\\p{L})انا (?:كتير |جدا |${NOT})?${any(`${FEELING_F} ${STATE_F}`)}`),
    re(`${I_AM}${any(WOMAN)}`),
    re(`(?<!\\p{L})انا ${NOT}${any(MAN)}`),
    re(`(?<!\\p{L})(?:احكي|حاكيني|احكو|خاطبني|خاطبيني)[^\\n]{0,12} (?:ك|زي |متل )?${any(WOMAN)}`),
  ],
};

/** The form the customer last used for themself in these messages, or null. */
export function addressOf(messages: (string | null)[]): Address {
  let found: Address = null;
  for (const message of messages) {
    let at = -1;
    for (const form of ["m", "f"] as const) {
      for (const r of SAYS[form]) for (const m of plain(message ?? "").matchAll(r)) if (m.index > at) [at, found] = [m.index, form];
    }
  }
  return found;
}

const START = "(?<!\\p{L})(?:و|ف)?";
const FEMALE = [
  // vocatives and "you are"
  `${START}(?:يا )?${any("عزيزتي حبيبتي اختي غاليتي سيدتي انتي حابه مهتمه")}`,
  `(?<!\\p{L})(?:اذا|لو|انت|كنت|كنتي|انك|بما انك|مدام|دام) (?:لسا |لسه |مش )?${any("محتاجه ناويه مستعجله متردده محتاره عارفه شايفه متاكده موافقه مستنيه بدكي")}`,
  // "for you / with you / you want"
  `${START}(?:ل|ب|ع)?${any("بدكي الكي معكي عندكي فيكي عليكي منكي بخدمتكي")}`,
  // orders: ابعتي، شوفي، خبرينا...
  `${START}(?:ابعتي|ابعثي|شوفي|خبري|اختاري|اطلبي|تفضلي|اكتبي|جربي|قولي|اسالي|تواصلي|راسلي|اضغطي|خدي|خذي|شرفي|تعالي|زوري|ادخلي|افتحي|استفسري|اخبري|ارسلي|حددي|فوتي|تاكدي|تابعي|سامحي|اعذري|طمني|خليكي|تصفحي|اطلعي|لاحظي)(?:نا|لنا|لي|ني|لو|له|ها|ه|هم|لنا اياها)?(?!\\p{L})`,
  // you + verb: بتحبي، تختاري...
  `${START}(?:ب|رح |ح|راح )?ت(?:حبي|قصدي|دوري|فضلي|قدري|عرفي|شوفي|طلبي|بعتي|بعثي|ختاري|كتبي|سالي|تواصلي|عملي|لبسي|ستعملي|ستخدمي|جربي|راسلي|خبري|شرفي|زوري|روحي|اخدي|اخذي|وخدي|كوني|رجعي|ريدي|رغبي|شتري|قولي|حددي|تفرجي|كملي|حتاجي|ستفسري|حجزي|دفعي|هتمي)(?:ن|نا|لنا|لي|ني|ها|ه|هم)?(?!\\p{L})`,
  `${START}(?:طلب|حبي|شف|اختر|بعت|كن|سال|قصد|نور|شرف|وصل|سمح|جرب|لبس|شري|اشتري)تي(?:نا|لنا|لي|ني|ها|ه)?(?!\\p{L})`,
].map(re);
const MALE = [`${START}(?:يا )?${any("عزيزي حبيبي اخي سيدي حابب مهتم بتحب تحب")}`, `(?<!\\p{L})(?:اذا|لو|انت|كنت|انك) (?:لسا |لسه |مش )?${any("محتاج ناوي مستعجل متردد محتار")}`].map(re);
const TITLES = /(?<!\p{L})(?:han[ıi]mefendi|beyefendi|abla|ablac[ıi][ğg][ıi]m|abi|abic[ıi]m|karde[şs]im|bac[ıi]m|sir|ma'?am|madam)(?!\p{L})/iu;

/** A word in the reply that takes the customer for a woman (or a man) when they did not say so, or null. */
export function wrongAddress(reply: string, address: Address): string | null {
  const bare = reply.replace(/(?:https?:\/\/|www\.)\S+/g, " ");
  const title = TITLES.exec(bare);
  if (title) return title[0];
  if (address !== "f") {
    // Written with its vowel: بدكِ، إلكِ، أنتِ
    const kasra = /\p{L}[\p{L}\u064B-\u0652]*كِ(?![\p{L}\u064B-\u0652])|(?<!\p{L})[أا]نتِ(?![\p{L}\u064B-\u0652])/u.exec(bare.normalize("NFC"));
    if (kasra) return kasra[0];
  }
  const said = plain(bare);
  for (const r of address === "f" ? MALE : address === "m" ? FEMALE : [...FEMALE, ...MALE]) {
    const m = said.matchAll(r).next().value;
    if (m) return m[0].trim();
  }
  return null;
}
