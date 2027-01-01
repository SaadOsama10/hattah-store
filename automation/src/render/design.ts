// «الغرزة» — the current HATTAH design system (cross-stitch on dyed linen). Draws every format with design/stage.html in Chromium:
// stills, animated stories, carousel panoramas and reels. The previous templates stay in this folder (see `classicDesign`).
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium, type Browser, type Page } from "playwright";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SOCIAL_BUCKET } from "../db.js";
import { ffmpegBin } from "../ffmpeg.js";
import { effectivePrice, sortedImages } from "../products.js";
import { log } from "../time.js";
import type { DesignText, PostType, ProductRecord } from "../types.js";
import { getCutoutDataUri } from "./cutout.js";
import { siteDisplay, whatsappDisplay } from "./render.js";

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../design");
export const FPS = 30;
export const STORY_SECONDS = 7;
/** SOCIAL_DESIGN=classic brings the archived templates back without touching code. */
export const classicDesign = () => process.env.SOCIAL_DESIGN === "classic";

type Kind = "flat" | "stand" | "person" | "full";
export type Theme = "cream" | "olive" | "terra" | "wine";
type Format = PostType;

export const COMPOSITIONS: Record<Format, string[]> = {
  feed: ["star", "word", "panel", "patch", "sewn"],
  story: ["rise", "spine", "hem", "curtain", "sewn"],
  reel: ["needle", "walk"],
  carousel: ["pano"],
};
/** Compositions built around a real photograph instead of the isolated product. */
const PHOTO_COMPS = new Set(["patch", "hem"]);
const THEME_BASE: Record<Theme, [number, number, number]> = { cream: [241, 230, 210], olive: [65, 78, 45], terra: [188, 111, 59], wine: [124, 22, 38] };
const PARTNER: Record<Theme, Theme> = { cream: "wine", olive: "terra", terra: "olive", wine: "cream" };

interface LibraryEntry {
  /** The word that is cross-stitched (each one was checked by eye in the stitch grid). */
  word: string;
  /** Shorter printed name, when the store's name is too long for a design. */
  name?: string;
  /** Prepared cut-outs: photo file name → how the product sits. First = preferred hero. */
  cuts: Record<string, Kind>;
  /** Photographs good enough to be sewn on whole. */
  scenes: string[];
  /** Never used: printed slogans, measurements, the back of a frame… */
  skip: string[];
}
const library: Record<string, LibraryEntry> = JSON.parse(readFileSync(path.join(DIR, "library.json"), "utf8")).products;

/** Words that read clearly as stitches, matched against a new product's name. */
const WORDS: [RegExp, string][] = [
  [/كوفي|شماغ/, "كوفية"], [/ثوب|عباي/, "ثوب"], [/شال|حجاب|فولار/, "شال"], [/قهو|فناجين|فنجان/, "قهوة"], [/شاي/, "شاي"], [/خبز|فطير|معجنات/, "خبز"],
  [/مفتول/, "مفتول"], [/سماقي/, "سماقية"], [/دوالي|ورق عنب/, "دوالي"], [/كيك|حلو|كنافة|معمول|بقلاوة/, "حلوى"], [/أقصى|اقصى/, "الأقصى"], [/قدس|قبة الصخرة/, "القدس"],
  [/مفتاح/, "مفتاح"], [/زيتون/, "زيتون"], [/لعبة|بازل/, "لعبة"], [/تطريز|مطر[ّ]?ز/, "تطريز"], [/فلسطين/, "فلسطين"],
];
const fileOf = (url: string) => decodeURIComponent(url.split("?")[0].split("/").pop() ?? "");

/** House rule: designs say «فلسطين», never «غزة». */
export const printable = (s: string) => s.replace(/غز[ّ]?اوي(ة)?/g, "فلسطيني$1").replace(/غز[ّ]?[ةه]/g, "فلسطين").replace(/تتريز/g, "تطريز");
/** Product name as printed: without the variant tail, quotes or brackets. */
export const printName = (n: string) => printable(n).split(/\s[–—-]\s/)[0].replace(/["«»“”]/g, "").replace(/\s*\([^)]*\)/g, "").replace(/\s+/g, " ").trim();

/* ───────────── which composition / colour ───────────── */

export interface DesignPlan {
  comp: string;
  theme: Theme;
}
interface Use extends DesignPlan {
  id: string;
  type: Format;
  at: number;
}
/** Plans made in this run (posts are rendered in parallel, before any of them is saved). */
const claimed: Use[] = [];

const lab = ([r, g, b]: number[]) => {
  const f = (v: number) => ((v /= 255) > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92);
  const [R, G, B] = [f(r), f(g), f(b)];
  const h = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [h((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047), h(0.2126 * R + 0.7152 * G + 0.0722 * B), h((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883)];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};
const deltaE = (a: number[], b: number[]) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

/** Average colour of the visible product. */
async function meanColour(png: Buffer): Promise<number[]> {
  const { data } = await sharp(png).resize(64, 64, { fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const s = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 128) (n++, (s[0] += data[i]), (s[1] += data[i + 1]), (s[2] += data[i + 2]));
  return s.map((v) => v / Math.max(1, n));
}

/** Least-recently-used choice that never equals the neighbour before or after it. Pure, so the rotation can be tested. */
export function chooseLeastUsed<T extends string>(options: T[], uses: { value: string; at: number }[], at: number, avoid: string[] = []): T {
  const before = uses.filter((u) => u.at <= at).sort((a, b) => b.at - a.at)[0]?.value;
  const after = uses.filter((u) => u.at > at).sort((a, b) => a.at - b.at)[0]?.value;
  const free = options.filter((o) => o !== before && o !== after);
  const fresh = free.filter((o) => !avoid.includes(o));
  const pool = fresh.length ? fresh : free.length ? free : options;
  const last = (o: string) => Math.max(-Infinity, ...uses.filter((u) => u.value === o).map((u) => u.at));
  return [...pool].sort((a, b) => last(a) - last(b) || options.indexOf(a) - options.indexOf(b))[0];
}

export interface DesignInput {
  id: string;
  type: Format;
  scheduledAt?: string | null;
  product: ProductRecord;
  text: Required<Pick<DesignText, "headline" | "subline">>;
  storeUrl?: string;
  /** Re-render with exactly this plan (e.g. only the music changes). */
  keep?: DesignPlan | null;
  /** A new look was asked for: do not return this composition again. */
  avoidComp?: string;
  /** Emoji-led caption lines, used for the facts slide. */
  details?: string[];
}

interface Assets {
  cut: string;
  kind: Kind;
  colour: number[];
  isPhoto: boolean;
  photos: string[];
  hasScene: boolean;
  word: string;
}

async function download(url: string): Promise<Buffer> {
  const local = process.env.PHOTO_DIR && path.join(process.env.PHOTO_DIR, fileOf(url));
  if (local && existsSync(local)) return readFileSync(local);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`photo ${res.status}: ${url}`);
  return Buffer.from(await res.arrayBuffer());
}
const dataUri = (b: Buffer, type: string) => `data:image/${type};base64,${b.toString("base64")}`;
const photoUri = async (url: string) => dataUri(await sharp(await download(url)).rotate().resize({ width: 1400, height: 1800, fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 92 }).toBuffer(), "jpeg");

/** Cut-outs prepared offline (design/library.json) live next to the automatic ones in Storage. */
async function preparedCutout(sb: SupabaseClient | null, file: string): Promise<Buffer | null> {
  const name = `${file.replace(/\.\w+$/, "")}.png`;
  const local = process.env.CUTOUT_DIR && path.join(process.env.CUTOUT_DIR, name);
  if (local && existsSync(local)) return readFileSync(local);
  if (!sb) return null;
  const { data } = await sb.storage.from(SOCIAL_BUCKET).download(`cutouts/v2/${name}`);
  return data ? Buffer.from(await data.arrayBuffer()) : null;
}

async function collect(sb: SupabaseClient | null, product: ProductRecord): Promise<Assets> {
  const entry = library[product.id];
  const all = sortedImages(product);
  const usable = all.filter((u) => !entry?.skip.includes(fileOf(u)));
  const images = usable.length ? usable : all;
  const word = entry?.word ?? WORDS.find(([re]) => re.test(printable(product.name_ar)))?.[1] ?? "فلسطين";

  let cut: Buffer | null = null;
  let kind: Kind = "flat";
  let heroUrl = "";
  for (const [file, k] of Object.entries(entry?.cuts ?? {})) {
    const url = all.find((u) => fileOf(u) === file);
    if (!url || !(cut = await preparedCutout(sb, file))) continue;
    kind = k;
    heroUrl = url;
    break;
  }
  if (!cut && !entry && sb) {
    // a product added after the library was made: automatic background removal (rejected results fall through to the photo)
    const uri = await getCutoutDataUri(sb, images[0]);
    if (uri) {
      cut = await sharp(Buffer.from(uri.split(",")[1], "base64")).trim({ threshold: 8 }).png().toBuffer();
      heroUrl = images[0];
      kind = /dress|shawl|hijab|keffiyeh/.test(product.category) ? "person" : /dish|sweet|coffee|figurine|game/.test(product.category) ? "stand" : "flat";
    }
  }
  const scenes = (entry?.scenes ?? []).map((f) => all.find((u) => fileOf(u) === f)).filter(Boolean) as string[];
  const isPhoto = !cut;
  if (!cut) {
    // no clean cut-out: the photograph itself becomes the object — a print lying on the cloth
    cut = await sharp(await download(scenes[0] ?? images[0])).rotate().resize(960, 1180, { fit: "cover" }).extend({ top: 26, bottom: 26, left: 26, right: 26, background: "#FBF8F1" }).png().toBuffer();
  }
  const ordered = [...new Set([...scenes, ...images.filter((u) => u !== heroUrl), ...images])].slice(0, 5);
  return { cut: dataUri(cut, "png"), kind, colour: isPhoto ? [251, 248, 241] : await meanColour(cut), isPhoto, photos: await Promise.all(ordered.map(photoUri)), hasScene: scenes.length > 0 || isPhoto, word };
}

/** Recent uses from the schedule plus the ones claimed in this run. */
async function history(sb: SupabaseClient | null, excludeId: string): Promise<Use[]> {
  const { data } = sb
    ? await sb.from("social_posts").select("id, post_type, scheduled_at, design").not("status", "in", "(skipped,composing)").not("design->>comp", "is", null).order("scheduled_at", { ascending: false }).limit(120)
    : { data: [] as any[] };
  const ids = new Set(claimed.map((c) => c.id));
  const saved = (data ?? []).filter((r: any) => !ids.has(r.id)).map((r: any) => ({ id: r.id, type: r.post_type as Format, at: new Date(r.scheduled_at).getTime(), comp: r.design.comp as string, theme: r.design.theme as Theme }));
  return [...saved, ...claimed].filter((u) => u.id !== excludeId);
}

async function plan(sb: SupabaseClient | null, i: DesignInput, a: Assets): Promise<DesignPlan> {
  if (i.keep && COMPOSITIONS[i.type].includes(i.keep.comp)) return { comp: i.keep.comp, theme: i.keep.theme };
  const at = new Date(i.scheduledAt ?? Date.now()).getTime();
  const uses = await history(sb, i.id);
  // ── from here to claimed.push nothing awaits, so parallel jobs cannot pick the same slot twice
  const same = uses.filter((u) => u.type === i.type).map((u) => ({ value: u.comp, at: u.at }));
  const options = COMPOSITIONS[i.type].filter((c) => !PHOTO_COMPS.has(c) || a.hasScene);
  const comp = chooseLeastUsed(options, same, at, i.avoidComp ? [i.avoidComp] : []);
  // feed, carousel and reel covers share the profile grid, so their colours alternate together
  const grid = uses.filter((u) => (i.type === "story" ? u.type === "story" : u.type !== "story")).map((u) => ({ value: u.theme, at: u.at }));
  const themes = Object.keys(THEME_BASE) as Theme[];
  const readable = themes.filter((t) => deltaE(THEME_BASE[t], a.colour) > 30);
  const theme = chooseLeastUsed(PHOTO_COMPS.has(comp) || !readable.length ? themes : readable, grid, at);
  claimed.push({ id: i.id, type: i.type, at, comp, theme });
  return { comp, theme };
}

/** Two or three short facts for the carousel, only from the product's own data / caption lines. */
function facts(p: ProductRecord, details: string[] = []): [string, string][] {
  const out: [string, string][] = [];
  const colours = p.product_colors.map((c) => c.label_ar.trim());
  if (colours.length > 1) out.push([colours.length <= 3 ? colours.join(" و") : `${colours.length} ألوان`, "الألوان المتوفرة"]);
  const sizes = p.product_sizes.map((s) => s.label.trim());
  if (sizes.length) out.push([sizes.length > 3 ? `من ${sizes[0]} إلى ${sizes.at(-1)}` : sizes.join("، "), "المقاسات المتوفرة"]);
  for (const line of details) {
    const m = /^[^\p{L}\p{N}]*([^:：]{3,26})[:：]\s*(.{4,90})$/u.exec(printable(line).trim());
    if (m && !/سعر|ليرة|TL|₺/.test(line) && m[1].trim().split(/\s+/).length <= 3) out.push([m[1].trim(), m[2].trim().replace(/[.،]$/, "")]);
  }
  return out.slice(0, 3);
}

/* ───────────── drawing ───────────── */

let browser: Browser | null = null;
export async function closeStudio() {
  await browser?.close();
  browser = null;
}

interface Spec extends Record<string, unknown> {
  w: number;
  h: number;
}
async function open(spec: Spec): Promise<Page> {
  browser ??= await chromium.launch({ args: ["--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: spec.w, height: spec.h }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.join(DIR, "stage.html")).href);
  await page.evaluate((s) => (window as any).build(s), spec);
  return page;
}
const shot = (page: Page, quality = 94, clip?: { x: number; y: number; width: number; height: number }) => page.screenshot({ type: "jpeg", quality, clip }) as Promise<Buffer>;

/** Plays the scene frame by frame into ffmpeg together with the music. (No `-shortest`: frames arrive slower than real time and it would cut the sound.) */
async function film(page: Page, seconds: number, music: { file: string; start: number }, o: { crf: number; lufs: number; fade: number }): Promise<Buffer> {
  const tmp = mkdtempSync(path.join(tmpdir(), "design-"));
  const outFile = path.join(tmp, "out.mp4");
  const ff = spawn(
    ffmpegBin(),
    [
      "-v", "error", "-y",
      "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
      "-ss", music.start.toFixed(3), "-i", music.file,
      "-t", String(seconds),
      "-af", `treble=g=-2:f=6000,loudnorm=I=${o.lufs}:TP=-2:LRA=7,alimiter=limit=0.89:attack=5:release=80,afade=t=in:st=0:d=0.2,afade=t=out:st=${(seconds - o.fade).toFixed(3)}:d=${o.fade}`,
      "-c:v", "libx264", "-preset", "medium", "-crf", String(o.crf), "-pix_fmt", "yuv420p", "-profile:v", "high", "-r", String(FPS),
      "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "2",
      "-movflags", "+faststart", outFile,
    ],
    { stdio: ["pipe", "ignore", "pipe"] },
  );
  let err = "";
  ff.stderr.on("data", (d: Buffer) => (err += d));
  const done = new Promise<void>((res, rej) => {
    ff.on("error", rej);
    ff.on("close", (code) => (code === 0 ? res() : rej(new Error(`ffmpeg exit ${code}: ${err.slice(-400)}`))));
  });
  done.catch(() => {}); // awaited below
  ff.stdin.on("error", () => {});
  const frames = Math.round(seconds * FPS);
  const started = Date.now();
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => (window as any).seek(t), i / FPS);
    if (!ff.stdin.write(await shot(page, 92))) await Promise.race([new Promise((r) => ff.stdin.once("drain", r)), done]);
  }
  ff.stdin.end();
  await done;
  const video = readFileSync(outFile);
  rmSync(tmp, { recursive: true, force: true });
  log(`video rendered: ${frames} frames in ${((Date.now() - started) / 1000).toFixed(0)}s`);
  return video;
}

/** 5 bars of 4 beats, then the order card for ≈ 4.2 s, ending on a beat. */
export const reelSeconds = (bpm: number) => {
  const beat = 60 / bpm;
  return Math.round((20 + Math.round(4.2 / beat)) * beat * FPS) / FPS;
};

async function prepare(sb: SupabaseClient | null, i: DesignInput): Promise<{ base: Record<string, unknown>; plan: DesignPlan }> {
  const a = await collect(sb, i.product);
  const p = await plan(sb, i, a);
  const price = effectivePrice(i.product);
  log(`design «${printName(i.product.name_ar)}» ${i.type}: ${p.comp} / ${p.theme}${a.isPhoto ? " (photo print)" : ""}`);
  const name = library[i.product.id]?.name ?? printName(i.product.name_ar);
  return {
    plan: p,
    base: {
      ...p,
      theme2: PARTNER[p.theme],
      name,
      price: price.current,
      oldPrice: price.old,
      from: price.from ?? false,
      por: price.current <= 0,
      site: siteDisplay(i.storeUrl),
      whatsapp: whatsappDisplay(),
      kind: a.kind,
      cut: a.cut,
      photos: a.photos,
      word: a.word,
      headline: printable(i.text.headline).replace(/[.،؛]$/, ""),
      subline: printable(i.text.subline).replace(/[،؛]$/, ""),
    },
  };
}

/** Feed post: one 1080×1350 JPEG. */
export async function renderFeed(sb: SupabaseClient | null, i: DesignInput): Promise<{ image: Buffer; plan: DesignPlan }> {
  const { base, plan } = await prepare(sb, i);
  const page = await open({ ...base, format: "feed", w: 1080, h: 1350 });
  try {
    return { image: await shot(page), plan };
  } finally {
    await page.close();
  }
}

/** Carousel: one panorama cut into 4–5 slides. */
export async function renderCarousel(sb: SupabaseClient | null, i: DesignInput): Promise<{ slides: Buffer[]; plan: DesignPlan }> {
  const { base, plan } = await prepare(sb, i);
  const f = facts(i.product, i.details);
  const n = f.length ? 5 : 4;
  const page = await open({ ...base, format: "carousel", slides: n, facts: f, w: 1080 * n, h: 1350 });
  try {
    const slides: Buffer[] = [];
    for (let k = 0; k < n; k++) slides.push(await shot(page, 94, { x: k * 1080, y: 0, width: 1080, height: 1350 }));
    return { slides, plan };
  } finally {
    await page.close();
  }
}

/** Story: 7 s video + its finished frame. */
export async function renderStory(sb: SupabaseClient | null, i: DesignInput, music?: { file: string; start: number }): Promise<{ video: Buffer | null; cover: Buffer; plan: DesignPlan }> {
  const { base, plan } = await prepare(sb, i);
  const page = await open({ ...base, format: "story", w: 1080, h: 1920 });
  try {
    const cover = await shot(page);
    return { cover, video: music ? await film(page, STORY_SECONDS, music, { crf: 21, lufs: -21, fade: 1.5 }) : null, plan };
  } finally {
    await page.close();
  }
}

/** Reel: video cut on the beat of `bpm` + a cover made for the profile grid. */
export async function renderReel(sb: SupabaseClient | null, i: DesignInput, bpm: number, music: { file: string; start: number }): Promise<{ video: Buffer; cover: Buffer; seconds: number; plan: DesignPlan }> {
  const { base, plan } = await prepare(sb, i);
  const size = { w: 1080, h: 1920 };
  const coverPage = await open({ ...base, format: "cover", ...size });
  const cover = await shot(coverPage);
  await coverPage.close();
  const page = await open({ ...base, format: "reel", beat: 60 / bpm, ...size });
  try {
    const seconds = reelSeconds(bpm);
    return { video: await film(page, seconds, music, { crf: 19, lufs: -19, fade: 1.8 }), cover, seconds, plan };
  } finally {
    await page.close();
  }
}
