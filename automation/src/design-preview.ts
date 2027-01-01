// Local preview of the design system with real products — writes files only, never touches the database or Instagram.
// Usage: tsx src/design-preview.ts <jobs.json> <outDir> [only-id,only-id] [--still]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadEnv } from "./env.js";
import { getSupabase } from "./db.js";
import { musicStartFor, trackFile, tracks } from "./music.js";
import { loadSettings, PRODUCT_SELECT } from "./pipeline.js";
import { closeStudio, reelSeconds, renderCarousel, renderFeed, renderReel, renderStory, STORY_SECONDS, type DesignInput } from "./render/design.js";
import type { PostType, ProductRecord } from "./types.js";

loadEnv();
interface Job { id: string; type: PostType; product: string; comp: string; theme: "cream" | "olive" | "terra" | "wine"; headline: string; subline?: string; details?: string[]; track?: number }
const [jobsFile, out, only] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const still = process.argv.includes("--still");
const jobs = (JSON.parse(readFileSync(jobsFile, "utf8")) as Job[]).filter((j) => !only || only.split(",").includes(j.id));
mkdirSync(out, { recursive: true });
const save = (name: string, b: Buffer) => writeFileSync(path.join(out, name), b);
const sb = getSupabase();
const settings = await loadSettings(sb);
const { data } = await sb.from("products").select(PRODUCT_SELECT);
const products = data as unknown as ProductRecord[];
for (const j of jobs) {
  const product = products.find((p) => p.id.startsWith(j.product))!;
  const input: DesignInput = { id: j.id, type: j.type, product, text: { headline: j.headline, subline: j.subline ?? "" }, storeUrl: settings.store_url, details: j.details, keep: { comp: j.comp, theme: j.theme } };
  const t = tracks()[j.track ?? 0];
  if (j.type === "feed") save(`${j.id}.jpg`, (await renderFeed(sb, input)).image);
  else if (j.type === "carousel") (await renderCarousel(sb, input)).slides.forEach((s, i) => save(`${j.id}-${i + 1}.jpg`, s));
  else if (j.type === "story") {
    const r = await renderStory(sb, input, still ? undefined : { file: await trackFile(sb, t), start: musicStartFor(t, 3, STORY_SECONDS) });
    save(`${j.id}.jpg`, r.cover);
    if (r.video) save(`${j.id}.mp4`, r.video);
  } else {
    const r = await renderReel(sb, input, t.bpm, { file: await trackFile(sb, t), start: musicStartFor(t, 2, reelSeconds(t.bpm)) });
    save(`${j.id}.jpg`, r.cover);
    save(`${j.id}.mp4`, r.video);
  }
}
await closeStudio();
process.exit(0);
