// every product on its page must carry a name, a descriptive line and a price
import { pages, P } from "../catalog-pages.mjs"; let n = 0, bad = 0; const seen = new Set();
for (const p of pages.slice(0, -5)) for (const m of p.html.matchAll(/<a class="item[^>]*href="([^"]+)">(.*?)<\/a>/gs)) { n++; seen.add(m[1]); if (!/<h3/.test(m[2]) || !/<p/.test(m[2]) || !/<b/.test(m[2])) bad++, console.log(p.id, m[1].slice(-8)); }
console.log(n, "entries,", seen.size, "products,", bad, "incomplete");
