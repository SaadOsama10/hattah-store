// Downloads the original product photos (read-only) into catalog/source/<id8>/<n>.<ext>; skips files already there.
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { products } = JSON.parse(readFileSync(path.join(root, "data/raw.json"), "utf8"));
const jobs = products.flatMap((p) => [...p.product_images].sort((a, b) => a.sort_order - b.sort_order).map((im, i) => ({ id: p.id.slice(0, 8), i: i + 1, url: im.image_url })));
let n = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let j; (j = jobs.shift()); ) {
    const ext = path.extname(new URL(j.url).pathname).toLowerCase() || ".jpg";
    const f = path.join(root, "source", j.id, `${j.i}${ext}`);
    if (existsSync(f)) continue;
    const r = await fetch(j.url);
    if (!r.ok) { console.log("FAIL", j.id, j.i, r.status); continue; }
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, Buffer.from(await r.arrayBuffer())); n++;
  }
}));
console.log("downloaded", n);
