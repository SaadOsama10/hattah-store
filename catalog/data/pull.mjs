// Read-only pull of every product from Supabase (anon key, SELECT only).
import { createClient } from "@supabase/supabase-js";
import { writeFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const here = path.dirname(fileURLToPath(import.meta.url));
const env = Object.fromEntries(readFileSync(path.join(here, "../../.env.local"), "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; }));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const { data: products, error } = await db.from("products").select("*, product_images(*), product_sizes(*), product_colors(*), product_quantities(*)").order("created_at");
if (error) throw error;
const { data: categories, error: e2 } = await db.from("categories").select("*").order("sort_order");
if (e2) throw e2;
writeFileSync(path.join(here, "raw.json"), JSON.stringify({ products, categories }, null, 1));
console.log(`${products.length} products, ${categories.length} categories`);
