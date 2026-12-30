// The catalogue, top to bottom. Every page = scene (photographs on an existing background) + the rope's way-points + text. mm on the trimmed page.
import { readFileSync } from "node:fs"; import { arc, bez, archPath, leaf, hook, panel } from "./lib-rope.mjs";
import { product, sections, T } from "./data/products.mjs"; import { dividers } from "./pages-dividers.mjs"; import clothing from "./pages-clothing.mjs"; import decor from "./pages-decor.mjs"; import table from "./pages-table.mjs"; import ending from "./pages-end.mjs"; import accessories from "./pages-accessories.mjs";
export const lang = "ar";
export const P = (id) => product(id, lang);
export const S = Object.fromEntries(sections(lang).map((s) => [s.key, s]));
export const price = (p) => p.por ? T[lang].por : `${p.from ? `<i>${T[lang].from}</i> ` : ""}<bdi dir="ltr">${p.price} ₺</bdi>`;
const at = (x, y, w, html, cls = "") => `<div class="at ${cls}" style="right:${297 - x}mm;top:${y}mm;width:${w}mm">${html}</div>`;
const nm = (p) => p.name.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/"([^"]+)"/g, "«$1»").replace(/«[A-Za-z ]+»/g, (m) => `<span class="nw">«<bdi dir="ltr">${m.slice(1, -1)}</bdi>»</span>`).replace(/\([^)]+\)/g, (m) => (m.length < 26 ? `<span class="nw">${m}</span>` : m)).replace(/[()](?![^<]*>)/g, (m) => `<span class="pr">${m}</span>`), sizes = (id) => P(id).sizes.map((s) => (s === "Xl" ? "XL" : s === "XXL" ? "2XL" : s)).join(" · ");
const LINES = JSON.parse(readFileSync(new URL("./data/lines.json", import.meta.url), "utf8"));
const item = (id, desc, cls = "", extra = "") => { const p = P(id); desc ||= LINES[id]; return `<a class="item ${cls}" href="${p.url}"><h3>${nm(p)}</h3>${desc ? `<p>${desc}</p>` : ""}${extra ? `<small>${extra}</small>` : ""}<b>${price(p)}</b></a>`; };
const count = (n) => (n >= 3 && n <= 10 ? `${n} قطع` : `${n} قطعة`);
const behind = (p) => ({ p, b: 1 });

const L = { x: 100, y: 98, r: 38 };
const TEES = [["e886924d-5", "e886924d", 240, 40.4], ["2e2e8f8c-3", "2e2e8f8c", 156, 43.4], ["ce9da275-4", "ce9da275", 72, 40]], LINE = [[240, 40.4, 6], [198, 42.8, 6], [156, 43.4, 6], [114, 42.6, 6], [72, 40, 6]];
const SEW = [54, 67, 80, 93, 106, 119, 132, 145];
const twig = bez([84, 157], [74, 138], [52, 120], [17, 116], 30);
/** outline of a jigsaw piece drawn in one go: bottom, left (knob), top (knob), right (socket) */
const JIG = [[127, 138.6], [122, 137.4], [111, 137.4], [100.5, 137.4], [97, 134], [97, 128.6], [95.4, 126.4], [91.4, 127.6], [87.6, 125.6], [86.4, 122], [87.6, 118.4], [91.4, 116.4], [95.4, 117.6], [97, 115.4], [97, 110], [100.5, 106.6], [105.6, 106.6], [107.6, 105], [106.4, 101], [108, 97.4], [111, 96.2], [114, 97.4], [115.6, 101], [114.4, 105], [116.4, 106.6], [121.6, 106.6], [125, 110], [125, 115.4], [123.4, 117.6], [119.4, 116.4], [115.6, 118.4], [114.4, 122], [115.6, 125.6], [119.4, 127.6], [123.4, 126.4], [125, 128.6], [125, 135, 2.4], [124.6, 141, 2.4]].map((p) => [p[0], p[1], p[2] ?? 0.8]);

const qr = (u) => `<a class="qrb" href="${u}"><div class="qr">{{qr:${u}}}</div><span>شاهد القسم على الموقع</span></a>`, D = dividers({ at, S, qr }), H = { at, item, nm, P, S, price, sizes, behind, qr, opts: (id, br) => P(id).options.map((o) => `<span class="nw">${o.label.replace(/^500g$/, "500 غرام").replace(/^(\d)kg$/, "$1 كغم")} <b class="in"><bdi dir="ltr">${o.price} ₺</bdi></b></span>`).join(br ? "<br>" : "<i>·</i>") }, A = clothing(H), B = accessories(H), C = decor(H), G = table(H), E = ending({ ...H, count });
export const pages = [
  { id: "cover", in: 0, out: 153, scene: { bg: { src: "cover-linen" }, items: [] },
    needle: { x: 80, y: 33, ang: 194, len: 62, w: 1.85 },
    rope: [{ b: 2, p: [[65, 54, 1.5, 1.15], [69, 47, 1.8, 1.15], [71.6, 39, 2, 1.15], [72.6, 31.8, 1.2, 1.15]] }, [[76, 24.5, 0.5, 1.15], [84, 20.5, 0.8, 1.3], [97, 23, 0.8, 1.9], [111, 34, 0.7, 2.7], [122.5, 48, 0.6], [132.5, 62, 0.5]],
      Array.from({ length: 34 }, (_, i) => { const k = i / 33, r = 46 + 6 * k, t = ((28 - 288 * k) * Math.PI) / 180; return [L.x + r * Math.cos(t), L.y - r * Math.sin(t), 0.5 + 0.5 * k]; }),
      arc(L.x, L.y, 52.5, 52.5, 92, 6, 8, 1.6, 3).map((p, i) => [p[0], p[1], [1.4, 2.4, 3.4, 3.6, 3, 2.2, 1.6, 1.3, 1.1][i]]), [[153, 118, 1], [153.4, 150, 1], [153, 180, 0.9]]],
    html: `<img class="logo" src="../public/images/hattah-logo.jpg" style="left:${L.x - L.r}mm;top:${L.y - L.r}mm;width:${2 * L.r}mm">${at(279, 120, 104, `<h1>فلسطين<br>في تفاصيلنا</h1><p class="lat">HATTAH</p><p class="ttl">كتالوج حَطّة</p>`, "cv")}` },

  { id: "opening", in: 153, out: 188, scene: { bg: { src: "gallery-cream", gain: 1.04 }, items: [] },
    rope: [[[155, 40, 5], [162, 85, 9], [174, 130, 9], [184, 170, 5]]],
    html: at(138, 80, 122, `<h2 class="big">من قلب فلسطين،<br>إلى كل بيت</h2>`) },

  { id: "index", in: 188, out: 80, scene: { bg: { src: "index-shelf" }, items: [
      { cut: "hoodie-black", x: 238, y: 47.5, h: 77, hang: 1 }, { cut: "4131805d-4", x: 238, y: 178, h: 32 }, { cut: "c7bcf2be-1", x: 170, y: 178, h: 60 }, { cut: "437d8759-2", x: 110, y: 178, h: 34 }, { cut: "6c77242e-1", x: 45, y: 178, h: 34 }] },
    rope: [[[190, 16, 2], [203, 30, 3], [221, 36.5, 3]], behind([[238, 38, 3]]), [[255, 35, 3], [268, 28, 2], [276, 25.5, 1.4], [282.5, 30, 1.4], [284, 44, 2], [283, 90, 2.5], [279, 128, 2]], behind([[266, 150, 1.4], [240, 160, 1], [214, 164, 1]]),
      [[205, 160, 1]], archPath(140, 92, 60, 70, 0, 8).reverse().map((p) => [...p, 1]), [[136.6, 152, 0.8], [132.6, 151, 0.8], [130, 145, 0.8]], JIG, behind([[122, 146, 0.6], [108, 156, 0.6], [97, 158, 0.6]]), [[88, 155, 1], [82, 159, 1.6], [80, 170, 2], [80, 188, 1.6]]],
    wires: [hook(238, 38, 10)],
    pegs: [[276.5, 28.6]],
    threads: [{ pts: twig, w: 1.15 }, ...[[7, 108, 12], [10, 236, 11], [14, 104, 13], [18, 232, 12], [22, 108, 12], [26, 226, 11]].map(([i, d, l]) => ({ pts: leaf(twig[i], d, l, 0.28), w: 0.85, smooth: 0.3 }))],
    html: `${at(166, 24, 130, `<h2>خمسة أبواب،<br>وحبلٌ واحد</h2><p>اتبع الحبل إلى القسم الذي يناديك.</p>`)}
      ${at(200, 92, 40, "")}${[["clothing", 206, 84, 38], ["accessories", 264, 182.5, 52], ["decor", 196, 182.5, 52], ["games", 131, 182.5, 42], ["palestinian-food", 72, 182.5, 54]].map(([k, x, y, w]) => at(x, y, w, `<a href="#d-${k === "palestinian-food" ? "food" : k}"><h4>${S[k].name}</h4><small>${count(S[k].count)}</small></a>`, "door")).join("")}` },

  E.story,
  D.clothing, A.hero, A.colours,

  { id: "thobes", in: 148, out: 281, z: 2, scene: { bg: { flat: "#FCF9F4" }, items: [
      { melt: "20a7ae65/1", crop: [0.24, 0.05, 0.76, 0.99], x: 218, y: 31, w: 62, white: 1, deepen: 1.6, ground: 0.34 }, { melt: "fc052f64/1", crop: [0.24, 0.05, 0.76, 0.99], x: 146, y: 13, w: 74, ground: 0.42 }] },
    rope: [[[147, 26, 2], [140, 58, 2.4], [135, 92, 3], [141, 121, 3]], behind([[152, 133, 3], [170, 141, 3], [200, 144, 3], [230, 137, 3], [256, 126, 3], [273, 121, 3]]), [[281, 126, 3], [284, 141, 3], [282.5, 170, 2]]],
    html: `${at(104, 44, 86, item("fc052f64", "أكمامٌ مفتوحة تنساب مع الخطوة، وتطريزٌ أحمر على سوادٍ عميق.", "", sizes("fc052f64")))}${at(104, 128, 86, item("20a7ae65", "القصّةُ نفسها على الأبيض.", "small", sizes("20a7ae65")))}` },

  A.girls,
  { id: "shawl", in: 44, out: 92, scene: { bg: { flat: "#FCF9F4" }, items: [{ melt: "66723fa5/7", crop: [0, 0.03, 1, 0.8885], x: 110, y: -3, w: 190, clean: [0, 0, 0.42, 1] }, { melt: "66723fa5/6", crop: [0.06, 0.02, 0.98, 0.9], x: 19, y: 113, w: 78 }] },
    rope: [[[46, 16, 1.5], [58, 33, 2], [82, 45, 2], [101, 50, 1.6]], ...SEW.flatMap((y) => [[[108.6, y, 1], [113, y + 2.4, 1.2], [118.5, y + 6, 0.3, 2.3]], behind([[119, y + 6.4, 0.1, 2.3], [114, y + 10.5, 0.1]])]), [[108.6, 158, 1], [104, 166, 1.2], [96, 182, 1.2]]],
    holes: SEW.map((y) => [119.3, y + 6.6]),
    html: at(92, 60, 74, item("66723fa5", "أسودٌ هادئ وتطريزٌ دافئ. 100 × 200 سم.", "small")) },

  A.shawls, A.maps, A.keffiyeh, A.shemagh,
  { id: "tees", in: 281, out: 12, dark: true, z: 5, scene: { bg: { src: "wall-olive", gain: 1.12 }, items: TEES.map(([c, , x, y]) => ({ cut: c, x, y: y - 0.6, h: 96, hang: 1, depth: 0.42 })) },
    rope: [[[280.4, 18, 4], [272, 31, 6], [257, 37.2, 6], ...LINE, [42, 32, 5], [28, 24.6, 3], [19, 20.2, 1.6], [13, 23.4, 1.6], [12, 37, 3], [12.4, 100, 4], [12, 165, 3]]],
    pegs: [[18.6, 23.6]], pins: TEES.flatMap(([, , x, y]) => [[x - 13.6, y, -2], [x + 13.6, y, 2]]),
    html: TEES.map(([, id, x]) => at(x + 38, 150, 76, item(id, "", "cap", sizes(id)), "mid")).join("") },

  A.tees2,
  { id: "hoodie", in: 92, out: 283, scene: { bg: { src: "index-shelf", zoom: 1.32, fy: 0, fx: 0.4, gain: 1.07, sat: 0.8 }, items: [
      { photo: "bbb813ed/1", x: 32, y: 24, w: 78, h: 118, crop: [1, 0.35, 1.225], shape: "arch", rim: false, sat: 1, warm: 0, inner: 0.7 }, { cut: "hoodie-black", x: 212, y: 57.5, h: 131, hang: 1, depth: 0.4 }] },
    rope: [[[92.4, 16, 1.2], [96, 31, 1]], archPath(32, 24, 78, 118, 4).slice(16).map((p) => [...p, 0.8]), [[114, 95, 0.8], [114, 122, 0.8], [113, 139, 0.8], [107, 146.3, 0.8], [95, 147.6, 0.8], [71, 147.6, 0.8], [47, 147.6, 0.8], [35, 146.3, 0.8], [29, 139, 0.8], [28, 122, 0.8], [28, 95, 0.8]], archPath(32, 24, 78, 118, 4).slice(0, 10).map((p) => [...p, 0.8]), [[78, 17.8, 2.8], [92, 20, 4.4], [112, 26, 4], [150, 36, 4], [184, 40.6, 4]], behind([[212, 41, 4]]), [[242, 36, 4], [262, 27, 2], [272, 21.5, 1.5], [279.5, 25, 1.5], [282.5, 42, 2.5], [284, 100, 4], [283.5, 160, 3]]],
    pegs: [[273, 24.8]], wires: [hook(212, 41, 17)],
    html: at(114, 156, 96, item("bbb813ed", "متوفر بالأبيض والأسود.", "small", sizes("bbb813ed"))) },
  A.gold, A.line, A.life, A.pair, A.heart, A.pitch,
  D.accessories, B.necklaces, B.jewellery, B.keychains, B.tasbih, B.walletsA, B.walletsB, B.bookmarks, B.passport, B.stickers,
  D.decor, C.dome, C.domes, C.figurines, C.tatreez, C.woodmap, C.mirrors, C.flags, C.frames, C.arches, C.desk, C.coffee,
  D.games, G.game, G.puzzles, G.kids, D.food, G.maftoul, G.dawali, G.home, G.lotus, G.cakes,
];
// every product is looked up on the pages above, so the index can never point to the wrong page
const where = (id) => { const u = P(id).url, i = pages.findIndex((p) => p.html.includes(`href="${u}"`)); if (i < 0) throw new Error("product without a page: " + u); return { id: pages[i].id, n: i + 1 }; };
pages.push(...E.index(where), E.order, E.back);
