// Story, index of all products, how to order (the knot) and the back cover (the rope returns to its needle).
import { readFileSync } from "node:fs"; import { bez } from "./lib-rope.mjs";
const raw = JSON.parse(readFileSync(new URL("./data/raw.json", import.meta.url), "utf8"));
export const WA = "https://wa.me/905529987112", IG = "https://www.instagram.com/hattah.store.co", SITE = "https://hattahstore.com";
const RS = bez([80, 0], [80, 98], [254, 98], [254, 210], 40), ltr = (s) => `<bdi class="nw" dir="ltr">${s}</bdi>`;
const COL = [283, 213.3, 143.7, 74], TOP = 26, ROW = 18.9;
export default ({ at, nm, P, S, price, count }) => {
  const ids = (key) => { const ks = [key, ...raw.categories.filter((c) => c.parent_key === key).map((c) => c.key)]; return raw.products.filter((p) => ks.includes(p.category)).sort((a, b) => ks.indexOf(a.category) - ks.indexOf(b.category)).map((p) => p.id.slice(0, 8)); };
  /** pages: the finished list, to look up the page every product is shown on */
  const list = (key, col, where, from = 0, to = 99) => at(COL[col], 14.5, 130, `<h4>${S[key].name} <small>${from ? "تتمّة" : count(S[key].count)}</small></h4>`, "ixh") + ids(key).slice(from, to).map((id, i) => { const p = P(id), n = where(id); return at(COL[col + Math.floor(i / 9)], TOP + (i % 9) * ROW, 60, `<a href="#${n.id}" class="ix"><img src="images/thumbs/${id}.jpg"><span><em>${nm(p)}</em><b><span>${price(p)}</span><i class="pn">ص ${n.n}</i></b></span></a>`); }).join("");
  const bg = (color) => ({ bg: { color, kind: "paper" }, items: [] });
  return {
    story: { id: "story", in: 80, out: 254, scene: { bg: { color: "#EFE3CF", kind: "paper" }, items: [{ photo: "791f1cc4/2", x: 77, y: -3, w: 223, h: 216, crop: [0.5, 0.3, 1], poly: [[80, -3], ...RS, [254, 213], [300, 213], [300, -3]], shape: "rect", rim: false, inner: 0, sat: 1, warm: 0 }] },
      rope: [RS.slice(4, -4).map((p) => [...p, 1.4])],
      html: at(158, 122, 130, `<h2>اسمٌ من الكوفية</h2><p>«حَطّة» هو اسم الكوفية عند أهل فلسطين. اخترناه لأنه يجمع ما نحمله: تراث فلسطين في قطعٍ تُلبس وتُهدى وتُعلَّق على الجدار، وأكلاتٌ بطعم البيت.</p><p class="sig">نحمل فلسطين في التفاصيل.</p>`, "story") },
    index: (where) => [
      { id: "products-1", in: 148.5, out: 78.8, scene: bg("#F1E7D4"), rope: [[[148.5, 20, 1], [148.5, 60, 1], [148.5, 120, 1], [148.5, 180, 1]].map((p) => p), [[146, 195, 1], [136, 200, 1], [92, 200.4, 1], [81, 204, 1]]], html: list("clothing", 0, where) },
      { id: "products-2", in: 78.8, out: 148.5, scene: bg("#EBDCC3"), rope: [[[78.8, 20, 1], [78.8, 100, 1], [78.8, 180, 1], [81, 195, 1], [92, 200, 1], [114, 200.6, 1], [136, 200.6, 1], [146, 204, 1]]], html: list("accessories", 0, where) + list("decor", 3, where, 0, 9) },
      { id: "products-3", in: 148.5, out: 218.2, scene: bg("#F1E7D4"), rope: [[[148.5, 20, 1], [148.5, 100, 1], [148.5, 180, 1], [151, 195, 1], [162, 200, 1], [184, 200.6, 1], [206, 200.6, 1], [216, 204, 1]]], html: list("decor", 0, where, 9, 27) + list("games", 2, where) + list("palestinian-food", 3, where) }],
    order: { id: "order", in: 218.2, out: 40, dark: true, folioX: 56, scene: { bg: { src: "linen-olive", gain: 0.95 }, items: [] },
      rope: [[[218.4, 12, 0.6], [219, 24, 0.8], [226, 35, 1], [244, 39, 1.2], [272, 41, 1.4], [286, 52, 1.4], [288.4, 84, 1.4], [286, 122, 1.4], [272, 134, 1.4], [230, 137, 1.4], [160, 138, 1.4], [94, 137, 1.4], [74, 130, 1.4], [69, 106, 1.4], [70, 66, 1.4], [78, 46, 1.4], [98, 38, 1.4], [150, 36, 1.4], [196, 34, 2], [218, 28, 3.6], [231, 20, 3], [230, 11, 2]], ({ p: [[222, 9.6, 0.1], [214, 10.4, 0.1]], b: 0 }), [[202, 14, 1], [170, 17, 1.4], [110, 17, 1.4], [62, 19, 1.4], [42, 32, 1.4], [38, 64, 1.4], [39, 120, 1.4], [40, 180, 1.4]]],
      html: at(276, 54, 190, `<h2 class="big">اخترتَ قطعتك؟</h2>`, "ord") + [["1", "اضغط اسم القطعة لتفتح صفحتها على الموقع."], ["2", "أرسل لنا اسمها والمقاس أو اللون على واتساب."], ["3", "نتّفق معك على التفاصيل ونجهّز طلبك."]].map(([n, t], i) => at(276 - i * 66, 92, 58, `<h3>${n}</h3><p>${t}</p>`, "ord")).join("")
        + [[276, WA, "واتساب", "+90 552 998 71 12"], [206, SITE, "الموقع", "hattahstore.com"], [136, IG, "إنستغرام", "@hattah.store.co"]].map(([x, u, a, b]) => at(x, 152, 66, `<a href="${u}" class="oq"><div class="qr">{{qr:${u}}}</div><span><strong>${a}</strong>${ltr(b)}</span></a>`)).join("") },
    back: { id: "back", in: 40, nofolio: true, scene: { bg: { src: "cover-linen", flip: true }, items: [] }, needle: { x: 210, y: 53, ang: 194, len: 62, w: 1.85 },
      rope: [[[40, 24, 1.2], [38, 60, 1.2], [36, 110, 1.2], [40, 152, 1.2], [58, 176, 1.2], [96, 184, 1.2], [160, 186, 1.2], [220, 183, 1.2], [262, 166, 1.2], [277, 130, 1.2], [274, 88, 1.2], [256, 58, 1, 2.6], [240, 46, 0.8, 2], [227, 42, 0.8, 1.7], [214, 40.5, 0.8, 1.3], [206, 44.5, 0.5, 1.15]], { b: 2, p: [[202.6, 51.8, 1.2, 1.15], [201.6, 59, 2, 1.15], [199, 67, 1.8, 1.15], [195, 74, 1.5, 1.15]] }],
      html: `<img class="logo" src="../public/images/hattah-logo.jpg" style="left:89mm;top:62mm;width:52mm">${at(262 - 12, 92, 100, `<h2>نحمل فلسطين<br>في التفاصيل</h2><p><a href="${SITE}">${ltr("hattahstore.com")}</a><a href="${WA}">${ltr("+90 552 998 71 12")}</a><a href="${IG}">${ltr("@hattah.store.co")}</a></p>`, "bk")}` },
  };
};
