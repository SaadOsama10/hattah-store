// Re-creates parts of one post (or several: --post=id1,id2,…). Usage: tsx src/regenerate.ts --post=<uuid> --what=image|caption|both|swap|to-reel|music
// --what=music re-renders a reel/story video with a freshly chosen track, keeping the product, on-screen text and caption exactly as they are.
// A story re-rendered with --what=image keeps its product and texts and becomes an animated video story.
import { loadEnv } from "./env.js";
import { getSupabase } from "./db.js";
import { Renderer } from "./render/render.js";
import { ReelRenderer } from "./render/archive/reel.js";
import { log } from "./time.js";
import { applyManualParams, buildCarouselAssets, buildReelAssets, buildPostAssets, loadCategories, loadProduct, loadSettings, manualTrack, pickProducts } from "./pipeline.js";

loadEnv();
const arg = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];
const postIds = (arg("post") ?? "").split(",").filter(Boolean);
const what = arg("what") ?? "both";
if (!postIds.length) throw new Error("--post is required");

const sb = getSupabase();
const settings = await loadSettings(sb);
const cats = await loadCategories(sb);
const renderer = new Renderer(sb);
const reelRenderer = new ReelRenderer(sb);
try {
  for (const postId of postIds) {
  const { data: post, error } = await sb.from("social_posts").select("*").eq("id", postId).single();
  if (error || !post) throw new Error(`post not found: ${error?.message}`);
  if (what === "to-reel" && post.post_type !== "feed") throw new Error("to-reel needs a feed post");
  if (["publishing", "published"].includes(post.status)) throw new Error(`post is ${post.status}; cannot regenerate`);

  let productId = post.product_id as string;
  let angle = post.angle;
  let design = post.design;
  if (what === "swap") {
    const dayStart = new Date(post.scheduled_at);
    dayStart.setUTCHours(0, 0, 0, 0);
    const { data: sameDay } = await sb
      .from("social_posts")
      .select("product_id")
      .gte("scheduled_at", new Date(dayStart.getTime() - 3 * 3600e3).toISOString())
      .lt("scheduled_at", new Date(dayStart.getTime() + 21 * 3600e3).toISOString());
    const [pick] = await pickProducts(sb, settings, cats, 1, {
      excludeIds: [...(sameDay ?? []).map((r) => r.product_id), productId].filter(Boolean),
    });
    if (!pick) throw new Error("no other eligible product to swap in");
    productId = pick.product.id;
    angle = pick.angle;
    design = null;
    log(`swapping to «${pick.product.name_ar}» (${angle})`);
  }

  // Manual posts keep the photos (and music) the owner chose.
  const manual = post.is_manual && what !== "swap" ? post.manual_params : null;
  const product = applyManualParams(await loadProduct(sb, productId), manual);
  const track = manualTrack(manual);

    const image = true; // image text comes from the same call as the caption, so always re-render
    const caption = what === "caption" || what === "both" || what === "swap";
    // A reel is re-rendered whole (hook text, caption and video come from one model call).
    let assets;
    if (post.post_type === "carousel") {
      // --what=image keeps the caption and texts (design-only re-render); caption/both/swap rewrite them
      assets = await buildCarouselAssets(sb, renderer, settings, cats, { ...post, angle, design: what === "image" ? post.design : null }, product, undefined, { reuseText: what === "image" });
    } else if (post.post_type === "reel" || what === "to-reel") {
      const { count } = await sb.from("social_posts").select("id", { count: "exact", head: true }).eq("post_type", "reel");
      const fixed = what === "music" && post.design?.headline && post.design?.subline ? { design: { headline: post.design.headline as string, subline: post.design.subline as string }, caption: post.caption_full as string | null } : undefined;
      assets = await buildReelAssets(sb, reelRenderer, settings, cats, { ...post, angle }, product, (count ?? 0) + [...postId].reduce((a, c) => a + c.charCodeAt(0), 0), what === "to-reel", undefined, { track, fixed, look: what === "music" ? "keep" : "change" }); // varied track per reel
    } else {
      assets = await buildPostAssets(sb, renderer, settings, cats, { ...post, angle, design }, product, {
        image,
        caption,
      }, undefined, { firstPhoto: !!manual, track, look: what === "music" ? "keep" : what === "swap" ? undefined : "change" });
    }
    const patch: Record<string, unknown> = { ...assets, product_id: productId, angle, error: null, attempts: 0 };
    if (post.status === "failed") patch.status = "draft";
    if (what === "swap") patch.status = "draft";
    // to-reel: the feed post becomes a reel of the same product, keeping its caption, slot and approval.
    if (what === "to-reel") patch.post_type = "reel";
    const { error: upErr } = await sb.from("social_posts").update(patch).eq("id", postId);
    if (upErr) throw new Error(upErr.message);
    log("regenerated", what);
  }
} finally {
  await renderer.close();
  await reelRenderer.close();
}
// Explicit exit: leftover keep-alive sockets / browser handles must never hang the Actions job.
process.exit(0);
