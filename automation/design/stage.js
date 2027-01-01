/* «الغرزة» — the HATTAH social design system. One page draws every format; Node (src/render/design.ts) feeds it a spec,
   calls build(spec) and then seek(t) (seconds; Infinity = the finished still). Everything is sewn: cross-stitch motifs on dyed linen. */
const THEMES = {
  cream: { base: "#F1E6D2", ink: "#3B4728", a: "#A81C2E", b: "#4A5A34", soft: "#6B5A45" },
  olive: { base: "#414E2D", ink: "#F4EBDA", a: "#F4EBDA", b: "#D08A50", soft: "#E3D8BF" },
  terra: { base: "#BC6F3B", ink: "#FBF3E4", a: "#FBF1DF", b: "#55301A", soft: "#FBEFDB" },
  wine: { base: "#7C1626", ink: "#F8EBD8", a: "#F6E6CF", b: "#D98A55", soft: "#F2DCC6" },
};
const $ = (tag, css = {}, parent = stage, cls = "", html = "") => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(css)) e.style[k] = typeof v === "number" && !["opacity", "zIndex", "fontWeight"].includes(k) ? v + "px" : v;
  e.className = cls; if (html) e.innerHTML = html; parent?.append(e); return e;
};
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (t, s, d) => clamp((t - s) / d);
const out = (x) => 1 - (1 - x) ** 4, io = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2), back = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
let W, H, TH, SP, anims = [];
const on = (f) => anims.push(f);

/* ── stitches ── */
let sprites = [];
async function loadSprites() { for (let i = 0; i < 6; i++) { const m = new Image(); m.src = `assets/st${i}.png`; await m.decode(); sprites.push(m); } }
const tints = {};
function tint(color, S) { // six tinted sprites with a baked soft shadow, drawn 1:1
  const key = color + S; if (tints[key]) return tints[key];
  const k = S / 128, n = Math.ceil(176 * k), pad = Math.ceil(S * 0.25);
  return (tints[key] = sprites.map((m) => {
    const o = new OffscreenCanvas(n, n), g = o.getContext("2d"), v = parseInt(color.slice(1, 3), 16) + parseInt(color.slice(3, 5), 16); g.filter = `brightness(${v > 400 ? 1.34 : 1.12})`; g.drawImage(m, 0, 0, n, n); g.filter = "none"; g.globalCompositeOperation = "multiply"; g.fillStyle = color; g.fillRect(0, 0, n, n); g.globalCompositeOperation = "destination-in"; g.drawImage(m, 0, 0, n, n);
    const q = new OffscreenCanvas(n + pad * 2, n + pad * 2), h = q.getContext("2d"); h.shadowColor = "rgba(25,12,4,.5)"; h.shadowBlur = S * 0.14; h.shadowOffsetX = S * 0.03; h.shadowOffsetY = S * 0.08; h.drawImage(o, pad, pad);
    return { q, off: 24 * k + pad };
  }));
}
/** cells: [x, y, color] in grid units; order = sewing order. Returns {el, draw(n)} */
function stitches(cells, S, box, parent = stage) {
  const c = $("canvas", { left: box.x, top: box.y }, parent); c.width = box.w; c.height = box.h; const g = c.getContext("2d");
  const ox = box.ox ?? 0, oy = box.oy ?? 0; let done = 0;
  cells = cells.filter(([x, y]) => x * S + ox > -S * 1.3 && y * S + oy > -S * 1.3 && x * S + ox < box.w + S * 0.3 && y * S + oy < box.h + S * 0.3);
  const put = ([x, y, col]) => { const s = tint(col, S)[mod(Math.round(x * 7 + y * 13 + x * y), 6)]; g.drawImage(s.q, x * S + ox - s.off, y * S + oy - s.off); };
  const draw = (n) => { n = Math.min(cells.length, Math.max(0, Math.round(n))); if (n < done) { g.clearRect(0, 0, c.width, c.height); done = 0; } while (done < n) put(cells[done++]); };
  return { el: c, draw, n: cells.length, cells };
}
const sew = (st, s, d, ease = io) => on((t) => st.draw(st.n * ease(prog(t, s, d))));

/* ── tatreez motifs (functions of grid coordinates → colour index 0 none, 1 main, 2 second) ── */
const star = (x, y, k) => { x = Math.abs(x); y = Math.abs(y); if (x < y) [x, y] = [y, x]; return y >= 1 && x > y && x <= y + k && y <= k; }; // the eight-pointed star
const dist = (x, y) => Math.abs(x) + Math.abs(y);
const bigStar = (k) => (x, y) => (star(x, y, k) ? 1 : x === 0 && y === 0 ? 2 : [2 * k + 4, 2 * k + 6].includes(dist(x, y)) ? 2 : dist(x, y) === 2 * k + 11 ? 1 : 0);
const mod = (a, n) => ((a % n) + n) % n;
/** border strip, 15 cells wide, repeat 14: stars in a diamond chain between two rails */
const border = (x, y) => { const X = x - 7, Y = mod(y, 14) - 7; if (x === 0 || x === 14) return 2; if (x === 1 || x === 13) return 0; if (star(X, Y, 2)) return 1; if (X === 0 && Y === 0) return 2; const d = dist(X, Y); if (d === 6) return 2; if (d >= 9 && d <= 10 && Math.abs(X) >= 3) return 1; if (d === 12) return 2; return 0; };
/** cypress: tiered tree, width 11, height 15 */
const cypress = (x, y) => { const X = Math.abs(x - 5); if (y < 0 || y > 14) return 0; if (y >= 12) return X === 0 ? 2 : 0; const r = y % 4, w = Math.floor(y / 4) + r; return X <= w ? (X === 0 && r ? 2 : 1) : 0; };
const fillCells = (f, x0, x1, y0, y1, c1, c2) => { const o = []; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = f(x, y); if (v) o.push([x, y, v === 1 ? c1 : c2]); } return o; };
const radial = (cells, cx = 0, cy = 0) => cells.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy) || Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
/** An Arabic word as a stitch grid: a heavy kufi sampled `rows` cells per em (22 keeps every dot readable). Words come from a short, checked list (see WORDS in design.ts). */
function wordCells(word, color, rows = 22) {
  const px = 12, fs = rows * px, w = Math.ceil(fs * 6 / px) * px, h = fs * 3, o = new OffscreenCanvas(w, h), g = o.getContext("2d", { willReadFrequently: true });
  g.font = `900 ${fs}px Kufi`; g.direction = "rtl"; g.textAlign = "right"; g.fillText(word, w - px * 2, fs * 1.7); const d = g.getImageData(0, 0, w, h).data, out = [];
  for (let y = 0; y < h / px; y++) for (let x = 0; x < w / px; x++) { let s = 0; for (let a = 1; a < px; a += 2) for (let b = 1; b < px; b += 2) s += d[((y * px + a) * w + x * px + b) * 4 + 3]; if (s / 36 > 120) out.push([x, y, color]); }
  const xs = out.map((c) => c[0]), ys = out.map((c) => c[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  return { cells: out.map(([x, y, c]) => [x - x0, y - y0, c]).sort((a, b) => b[0] - a[0] || a[1] - b[1]), w: Math.max(...xs) - x0 + 1, h: Math.max(...ys) - y0 + 1 };
}

/* ── cloth, text, furniture ── */
function cloth(theme = TH, parent = stage, w = W, h = H) { parent.style.background = theme.base; }
function weave(parent = stage) { return [$("div", { backgroundPosition: SP.shift ?? "0 0" }, parent, "fill cloth"), $("div", { opacity: SP.theme === "cream" ? 1 : 0.62 }, parent, "fill light")]; } // printed ink sits UNDER the weave
const mctx = new OffscreenCanvas(10, 10).getContext("2d");
function ink(text, size, font = "Rakkas") { mctx.font = `${size}px ${font}, Plex`; mctx.direction = "rtl"; mctx.textAlign = "right"; const m = mctx.measureText(text); return { l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight }; }
const splits = (w, n) => (n === 1 ? [[w]] : w.slice(0, w.length - n + 1).flatMap((_, i) => splits(w.slice(i + 1), n - 1).map((r) => [w.slice(0, i + 1), ...r])));
/** headline → n lines, each scaled to the full width (poster setting); picks the split + line count that best fills maxH */
function poster(text, width, maxH, { gap = 0.1, maxSize = 600, lines } = {}) {
  const words = text.trim().split(/\s+/); let best = null;
  for (let n = 1; n <= Math.min(4, words.length); n++) { if (lines && n !== Math.min(lines, words.length)) continue;
    for (const s of splits(words, n)) {
      let L = s.map((x) => { const t = x.join(" "), m = ink(t, 100), size = Math.min(maxSize, (width / m.w) * 100); return { t, size }; });
      const meas = (k) => { let h = 0; const o = L.map((l, i) => { const z = l.size * k, m = ink(l.t, z), g = i ? z * gap : 0; h += g + m.a + m.d; return { ...l, size: z, m, base: h - m.d }; }); return { o, h }; };
      let r = meas(1); if (r.h > maxH) r = meas(maxH / r.h);
      const ratio = Math.max(...r.o.map((l) => l.size)) / Math.min(...r.o.map((l) => l.size)), score = 0.55 * (r.o.reduce((a, l) => a + l.m.w, 0) / r.o.length / width) + 0.45 * (r.o.reduce((a, l) => a + l.m.w * (l.m.a + l.m.d), 0) / (width * maxH)) - (ratio > 2.4 ? (ratio - 2.4) * 0.25 : 0);
      if (!best || score > best.score) best = { ...r, score };
    } }
  return best;
}
/** draws a poster block; align right|center|left inside [x, x+width]; returns bottom y and line elements */
function setPoster(p, x, y, width, color, align = "right", parent = stage) {
  const els = p.o.map((l) => { const left = align === "center" ? x + (width - l.m.w) / 2 : align === "left" ? x : x + width - l.m.w; return inkAt(l.t, l.size, left + l.m.l, y + l.base, color, parent); });
  return { els, bottom: y + p.h };
}
let LINEN;
function multiplyOver(g, c, im) { // multiply the weave into the letters only
  const o = new OffscreenCanvas(c.width, c.height), q = o.getContext("2d"); q.drawImage(c, 0, 0); q.globalCompositeOperation = "multiply"; q.filter = "brightness(1.27)"; q.drawImage(im, 0, 0); q.filter = "none"; q.globalCompositeOperation = "destination-in"; q.drawImage(c, 0, 0);
  g.globalCompositeOperation = "source-atop"; g.globalAlpha = 0.45; g.filter = "none"; g.drawImage(o, 0, 0);
}
function inkAt(text, size, rightX, base, color, parent = stage) { // canvas = exact ink placement, never clipped
  const m = ink(text, size), pad = 12, c = $("canvas", {}, parent); c.width = Math.ceil(m.w + pad * 2); c.height = Math.ceil(m.a + m.d + pad * 2); c.style.left = rightX - m.l - pad + "px"; c.style.top = base - m.a - pad + "px";
  const g = c.getContext("2d"); g.font = `${size}px Rakkas, Plex`; g.direction = "rtl"; g.textAlign = "right"; g.fillStyle = color; g.fillText(text, m.l + pad, m.a + pad); multiplyOver(g, c, LINEN); c.dataset.text = text; c.dataset.ink = [rightX - m.l, base - m.a, m.w, m.a + m.d].join(); return c;
}
const ltr = (s) => `<span class=ltr>${s}</span>`;
const money = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const priceHtml = () => (SP.por ? "" : `${SP.from ? "ابتداءً من " : ""}${ltr(`${money(SP.price)} TL`)}${SP.oldPrice ? ` <s style="position:static;opacity:.6;font-weight:500">${ltr(money(SP.oldPrice))}</s>` : ""}`);
function text(html, o, parent = stage) { const { size = 30, color = TH.ink, weight = 500, right, left, cx, top, max } = o; const e = $("div", { fontSize: size, color, fontWeight: weight, top }, parent, "t", html); let w = e.offsetWidth; if (max && w > max) { e.style.fontSize = Math.max(20, size * (max / w)) + "px"; w = e.offsetWidth; } e.style.left = (right != null ? right - w : cx != null ? cx - w / 2 : left) + "px"; return e; }
const logo = (x, y, s, parent = stage) => $("div", { left: x, top: y, width: s, height: s }, parent, "logo");
/** one quiet line: name + price on the right, address on the left. On-request products show the number instead of a price. */
function footer(y, { x = 84, site = true, color = TH.ink, soft = TH.soft, delivery, size = 31, parent = stage } = {}) {
  const R = W - x, els = [];
  els.push(text(SP.name, { right: R, top: y, size, weight: 600, color, max: W - 2 * x - 330 }, parent));
  els.push(SP.por ? text(`للطلب تواصل عبر الرقم ${ltr(SP.whatsapp)}`, { right: R, top: y + size * 1.45, size: size * 0.84, color: soft }, parent) : text(priceHtml(), { right: R, top: y + size * 1.4, size: size * 0.95, color: soft }, parent));
  if (site) els.push(text(ltr(SP.site), { left: x, top: y, size: size * 0.95, weight: 600, color }, parent));
  if (delivery && !SP.por) els.push(text("التوصيل متوفر", { left: x, top: y + size * 1.4, size: size * 0.86, color: soft }, parent));
  return els;
}

/* ── product ── */
let CUT = {};
async function img(src) { const m = new Image(); m.src = src; await m.decode(); return m; }
/** The cut-out with baked, realistic shadows (light from the top-left). kind: flat (lying on the cloth) | stand (on a surface) | person (wall behind, cut by the frame).
   box: {cx, bottom|cy, w, h} max size; returns {el, x, y, w, h}. The product pixels themselves are never touched. */
function product(box, { parent = stage, rot = 0, cut = CUT.main, kind = SP.kind, lift = 1, up = 1.9 } = {}) {
  const k = Math.min(box.w / cut.width, box.h / cut.height, up), w = Math.round(cut.width * k), h = Math.round(cut.height * k), P = Math.round(Math.max(w, h) * 0.2 + 40);
  const x = box.cx - w / 2, y = box.bottom != null ? box.bottom - h : box.cy - h / 2;
  const c = $("canvas", { left: x - P, top: y - P, transform: rot ? `rotate(${rot}deg)` : "none" }, parent); c.width = w + 2 * P; c.height = h + 2 * P; const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
  const sil = new OffscreenCanvas(c.width, c.height), s = sil.getContext("2d"); s.drawImage(cut, P, P, w, h); s.globalCompositeOperation = "source-in"; s.fillStyle = "#1b1006"; s.fillRect(0, 0, c.width, c.height);
  const sh = (dx, dy, blur, a) => { g.save(); g.filter = `blur(${blur}px)`; g.globalAlpha = a; g.drawImage(sil, dx, dy); g.restore(); };
  const u = Math.max(w, h) / 900;
  if (kind === "stand") {
    const e = (rx, ry, blur, a, dy) => { g.save(); g.filter = `blur(${blur}px)`; g.globalAlpha = a; g.fillStyle = "#1b1006"; g.beginPath(); g.ellipse(P + w / 2 + 10 * u, P + h - dy, rx, ry, 0, 0, 7); g.fill(); g.restore(); };
    e(w * 0.5, h * 0.05 + 12, 34 * u, 0.5, 4); e(w * 0.4, h * 0.02 + 7, 9 * u, 0.6, h * 0.02); sh(26 * u, 16 * u, 46 * u, 0.28);
  } else if (kind === "person" || kind === "full") { sh(34 * u, 26 * u, 44 * u, 0.42); sh(8 * u, 6 * u, 12 * u, 0.3); }
  else { sh(5 * u, 7 * u, 5 * u, 0.5); sh(16 * u, 24 * u, 20 * u * lift, 0.42); sh(34 * u, 56 * u, 56 * u * lift, 0.4); }
  g.drawImage(cut, P, P, w, h); return { el: c, x, y, w, h, k, rot };
}
const enter = (p, s, d = 1.1, from = { y: 90, s: 1.12 }) => on((t) => { const q = out(prog(t, s, d)), z = 1 + (from.s - 1) * (1 - q) + 0.018 * Math.max(0, t === Infinity ? 0 : t - s - d); p.el.style.transform = `translate(0,${(from.y ?? 0) * (1 - q)}px) rotate(${p.rot + (from.r ?? 0) * (1 - q)}deg) scale(${z})`; p.el.style.opacity = clamp(prog(t, s, 0.25)); });
const rise = (els, s, step = 0.12, d = 0.7, dy = 46) => els.forEach((e, i) => on((t) => { const q = out(prog(t, s + i * step, d)); e.style.opacity = q; e.style.translate = `0 ${dy * (1 - q)}px`; }));
const wipe = (els, s, step = 0.28, d = 0.6) => els.forEach((e, i) => on((t) => { const q = io(prog(t, s + i * step, d)); e.style.clipPath = q >= 1 ? "none" : `inset(-20px -20px -20px ${100 - q * 100}%)`; }));
/** a photo sewn onto the cloth like a patch: real crosses over its edge */
function patch(src, x, y, w, h, S, color, pos = "50% 50%", parent = stage) {
  w = Math.round(w / S) * S; h = Math.round(h / S) * S;
  const d = $("div", { left: x, top: y, width: w, height: h, boxShadow: "0 3px 5px rgba(20,10,2,.5),0 26px 46px rgba(20,10,2,.42)", overflow: "hidden" }, parent), i = $("div", { inset: 0, backgroundImage: `url(${src.src})`, backgroundPosition: pos }, d, "photo");
  const nx = w / S, ny = h / S, c = []; // crosses straddle the edge, half on the photo and half on the cloth
  for (let a = 0; a <= nx; a++) c.push([a - 0.5, -0.5]); for (let b = 1; b <= ny; b++) c.push([nx - 0.5, b - 0.5]); for (let a = nx - 1; a >= 0; a--) c.push([a - 0.5, ny - 0.5]); for (let b = ny - 1; b > 0; b--) c.push([-0.5, b - 0.5]);
  const q = stitches(c.map(([a, b]) => [a, b, color]), S, { x: x - S, y: y - S, w: w + 2 * S, h: h + 2 * S, ox: S, oy: S }, parent);
  return { el: d, im: i, st: q, x, y, w, h };
}

/* ── compositions ── */
const clothLayer = (theme = TH) => { const g = $("div", {}, stage, "fill"); g.style.background = theme.base; weave(); return g; };
/** one giant star; the sewing stops in a clean row at `until`, and leaves room for the logo label */
const starField = (cx, cy, S, k, until = H + 99, hole) => { const x0 = -Math.ceil(cx / S) - 1, x1 = Math.ceil((W - cx) / S) + 1, y0 = -Math.ceil(cy / S) - 1, y1 = Math.ceil((H - cy) / S) + 1;
  const c = fillCells(bigStar(k), x0, x1, y0, y1, TH.a, TH.b).filter(([x, y]) => (y + 0.5) * S + cy < until && !(hole && Math.hypot(x * S + cx - hole[0], y * S + cy - hole[1]) < hole[2])); return stitches(radial(c), S, { x: 0, y: 0, w: W, h: H, ox: cx - S / 2, oy: cy - S / 2 }); };
/** people cropped by their photo are tucked into a sewn cloth pocket, so there is never a cut edge */
function pocket(y) { const d = $("div", { left: 0, top: y, width: W, height: H - y, overflow: "hidden", background: TH.base, boxShadow: "0 -3px 5px rgba(18,8,2,.45),0 -22px 40px rgba(18,8,2,.34)" }); $("div", { backgroundPosition: `0 ${-y}px` }, d, "fill cloth"); $("div", { background: "linear-gradient(rgba(255,245,220,.13),rgba(0,0,0,0) 60px)" }, d, "fill");
  const S = 30, n = Math.ceil(W / S) + 1; return stitches(Array.from({ length: n }, (_, i) => [n - 2 - i, 0, TH.a]), S, { x: 0, y: y + 8, w: W, h: 60, ox: 0, oy: 4 }); }
const tucked = () => SP.kind === "person";
/** hero that ends at `floor`: lying/standing pieces keep clear of it, people sink into a pocket */
/** where a photo is held when its frame crops it: pictures of people keep the head */
const focus = () => (["person", "full"].includes(SP.kind) ? "50% 0%" : "50% 50%");
function hero(box, floor, o = {}) { if (!tucked()) return { p: product({ ...box, bottom: floor - 34 }, o) }; const p = product({ ...box, h: box.h + 40, bottom: floor + 26 }, o); return { p, seam: pocket(floor) }; }

/** share of a printed line's ink that the product would cover */
function hidden(line, box, bottom) { const q = 4, k = Math.min(box.w / CUT.main.width, box.h / CUT.main.height, 1.9), w = CUT.main.width * k, h = CUT.main.height * k, lx = parseFloat(line.style.left), ly = parseFloat(line.style.top), cw = Math.ceil(line.width / q), ch = Math.ceil(line.height / q), o = new OffscreenCanvas(cw, ch), g = o.getContext("2d", { willReadFrequently: true });
  const sum = () => { const d = g.getImageData(0, 0, cw, ch).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i]; return n; }; g.drawImage(line, 0, 0, cw, ch); const all = sum(); g.globalCompositeOperation = "destination-in"; g.drawImage(CUT.main, (box.cx - w / 2 - lx) / q, (bottom - h - ly) / q, w / q, h / q); return sum() / all; }

const COMPS = {
  /* 1 — نجمة: the product lies on one giant eight-pointed star, cropped by the frame */
  star() {
    clothLayer(); const fy = H - 116, head = poster(SP.headline, W - 168, 150, { lines: 1, maxSize: 190 }), hy = fy - 40 - head.h, floor = hy - (tucked() ? 62 : 14);
    sew(starField(W / 2, 545, 46, 7, tucked() ? H : hy - 34, [W - 126, 102, 78]), 0, 2.2);
    const { p, seam } = hero({ cx: W / 2, w: 900, h: floor - 84 }, floor); enter(p, 0.5); if (seam) sew(seam, 0.2, 1);
    wipe(setPoster(head, 84, hy, W - 168, TH.ink).els, 1.5); rise(footer(fy, { delivery: true }), 2.1); logo(W - 168, 60, 84);
  },
  /* 2 — كلمة: the headline at poster size, printed into the cloth; the product stands in front of it */
  word() {
    clothLayer(); const top = 184, fy = H - 116, pad = 62, head = poster(SP.headline, W - pad * 2, 430, { gap: 0.04, maxSize: 560 }), last = head.o.at(-1).m, floor = fy - (tucked() ? 76 : 4);
    const t = setPoster(head, pad, top, W - pad * 2, TH.ink, "center"); wipe(t.els, 0.1, 0.32);
    // type and product interlock, but the words must stay readable: the overlap shrinks until under 1.5% of the last line is hidden
    let over = last.d + last.a * 0.25, box; for (; over > 0; over -= 12) { box = { cx: W / 2, w: 920, h: floor - 34 - (top + head.h) + over }; if (hidden(t.els.at(-1), box, tucked() ? floor + 26 : floor - 34) < 0.015) break; }
    const { p, seam } = hero(box, floor); enter(p, 0.9, 1.2, { y: 320, s: 1.05 }); if (seam) sew(seam, 0.4, 1);
    rise(footer(fy), 2); logo(W / 2 - 42, 56, 84);
  },
  /* 3 — حاشية: a wide embroidered panel, like the side of a thobe; the product crosses it, off-centre */
  panel() {
    clothLayer(); const S = 27, R = W - 84, fy = H - 116; sew(stitches(fillCells(border, 0, 15, 0, Math.ceil(H / S) + 1, TH.a, TH.b), S, { x: 54, y: -S / 2, w: 15 * S + 30, h: H + S, ox: 8, oy: 0 }), 0, 2, (x) => x);
    const head = poster(SP.headline, 480, 300, { gap: 0.1, maxSize: 210 }), hy = 176; wipe(setPoster(head, R - 480, hy, 480, TH.ink).els, 1);
    const top = hy + head.h + 24, flat = SP.kind === "flat", floor = tucked() ? fy - 76 : fy - 10; let p;
    if (flat) p = product({ cx: 540, cy: (top + floor) / 2, w: 900, h: floor - top + 20 }, { rot: -7 }); else { const h = hero({ cx: 480, w: 860, h: floor - 34 - top + 60 }, floor); p = h.p; if (h.seam) sew(h.seam, 0.3, 1); }
    enter(p, 0.6, 1.1, { y: 0, s: 1.1, r: 7 }); rise(footer(fy, { site: !flat }), 2); if (flat) rise([text(ltr(SP.site), { right: R - 104, top: 82, size: 29, weight: 600 })], 2.2); logo(R - 84, 58, 84);
  },
  /* 4 — رقعة: a real photograph sewn onto the cloth with giant crosses */
  patch() {
    clothLayer(); const S = 44, w = S * 20, h = S * 19, x = (W - w) / 2, y = 74, fy = H - 116, p = patch(SP.photo, x, y, w, h, S, TH.a, SP.photoPos); patchIn(p);
    const room = fy - 26 - (y + p.h + 48), head = poster(SP.headline, W - 168, room, { maxSize: 200 }); wipe(setPoster(head, 84, y + p.h + 48 + (room - head.h) / 2, W - 168, TH.ink).els, 1.5); rise(footer(fy), 2.1); logo(x + 40, y + 40, 84);
  },
  /* 5 — كلمة مطرّزة: one word, cross-stitched, sewn letter by letter */
  sewn() {
    clothLayer(); const wd = wordCells(SP.word, TH.a), S = Math.min(Math.floor((W - 130) / wd.w), Math.floor(370 / wd.h)), top = 176; sew(stitches(wd.cells, S, { x: 0, y: 0, w: W, h: H, ox: (W - wd.w * S) / 2, oy: top }), 0.1, 2.3, (x) => x);
    const fy = H - 116, head = poster(SP.headline, W - 168, 110, { lines: 1, maxSize: 118 }), hy = fy - 34 - head.h, floor = hy - (tucked() ? 62 : 8), wb = top + wd.h * S;
    const { p, seam } = hero({ cx: W / 2, w: 880, h: floor - 34 - wb - 8 }, floor); enter(p, 1.1, 1.1, { y: 200, s: 1.04 }); if (seam) sew(seam, 0.4, 1);
    wipe(setPoster(head, 84, hy, W - 168, TH.ink, "center").els, 1.9); rise(footer(fy), 2.3); logo(W / 2 - 42, 56, 84);
  },
};
function patchIn(p, s = 0) { on((t) => { const q = out(prog(t, s, 1.2)); p.el.style.clipPath = q >= 1 ? "none" : `inset(0 0 ${100 - 100 * q}% 0)`; p.im.style.transform = `scale(${1.02 + 0.12 * (1 - q) + 0.012 * (t === Infinity ? 0 : Math.max(0, 7 - t))})`; }); sew(p.st, s + 0.5, 1.8, (z) => z); }

/* stories: all words sit between 250 px from the top and 350 px from the bottom; cloth, thread and product may bleed */
const STORIES = {
  /* 1 — شروق: a star rises from the bottom edge with the product in front of it; words above */
  rise() {
    clothLayer(); const head = poster(SP.headline, W - 168, 330, { gap: 0.06, maxSize: 300 }), hy = 372, fy = hy + head.h + 50, cy = 1330; const f = starField(W / 2, cy, 60, 8, H + 99); f.cells.splice(0, f.cells.length, ...f.cells.filter((c) => c[1] * 60 + cy > fy + 165)); f.n = f.cells.length; f.draw(0); sew(f, 0, 2.4);
    const top = fy + 150, p = tucked() ? product({ cx: W / 2, bottom: H + 8, w: 1040, h: H - top, }, { up: 3 }) : product({ cx: W / 2, cy: Math.min(cy - 10, top + 560), w: 960, h: 1060 }); enter(p, 0.6, 1.3, { y: 420, s: 1.02 });
    wipe(setPoster(head, 84, hy, W - 168, TH.ink).els, 1.3); rise(footer(fy, { delivery: true, size: 34 }), 2); logo(W - 168, 256, 88);
  },
  /* 2 — عمودي: the headline climbs the right edge, the product fills the rest */
  spine() {
    clothLayer(); const L = 1270, head = poster(SP.headline, L, 330, { lines: SP.headline.split(" ").length > 3 ? 2 : 1, gap: 0.02, maxSize: 420 }); const g = $("div", { left: W - 70 - head.h, top: 270 + L, width: L, height: head.h, transformOrigin: "0 0", transform: "rotate(-90deg)" });
    wipe(setPoster(head, 0, 0, L, TH.ink, "right", g).els, 0.1, 0.5, 1); const free = W - 70 - head.h;
    const p = tucked() ? product({ cx: free / 2 + 4, bottom: H + 8, w: free - 8, h: 1400 }, { up: 3 }) : product({ cx: free / 2 + 22, cy: 930, w: free - 44, h: 1040 }, { rot: SP.kind === "flat" ? -4 : 0 }); enter(p, 0.8, 1.2, { y: 0, s: 1.14, r: 5 });
    const n = []; n.push(logo(76, 262, 92)); n.push(text(SP.name, { left: 190, top: 268, size: 34, weight: 600, max: free - 210 }), SP.por ? text(`للطلب تواصل عبر الرقم ${ltr(SP.whatsapp)}`, { left: 190, top: 318, size: 28, color: TH.soft, max: free - 210 }) : text(priceHtml(), { left: 190, top: 316, size: 32, color: TH.soft })); rise(n.slice(1), 1.9);
    if (!tucked()) rise([text(ltr(SP.site), { left: 76, top: 1508, size: 36, weight: 600 })], 2.1); else rise([text(ltr(SP.site), { left: 190, top: 362, size: 29, weight: 600 })], 2.1);
  },
  /* 3 — حافة الثوب: a full photograph above, a cloth hem sewn over its lower part */
  hem() {
    const y = 1090; const ph = $("div", { left: 0, top: 0, width: W, height: y + 120, overflow: "hidden" }); const im = $("div", { inset: 0, backgroundImage: `url(${SP.photo.src})`, backgroundPosition: SP.photoPos ?? "50% 50%" }, ph, "photo"); on((t) => (im.style.transform = `scale(${1.02 + 0.016 * (t === Infinity ? 0 : Math.max(0, 7 - t))})`));
    $("div", { left: 0, top: y - 60, width: W, height: 70, background: "linear-gradient(transparent,rgba(15,8,2,.45))" }); const d = $("div", { left: 0, top: y, width: W, height: H - y, overflow: "hidden", background: TH.base }); $("div", { backgroundPosition: `0 -${y}px` }, d, "fill cloth"); $("div", { background: "linear-gradient(rgba(255,245,220,.16),rgba(0,0,0,0) 80px)" }, d, "fill");
    const S = 48; const n = Math.ceil(W / S) + 1, cells = []; for (let i = n; i >= -1; i--) cells.push([i, 0, TH.a]); sew(stitches(cells, S, { x: 0, y: y - S / 2, w: W, h: S * 1.6, ox: -6, oy: 4 }), 0.2, 1.4, (q) => q);
    // the hem itself: a row of small stars that runs off the bottom edge
    const s2 = 30, hemY = 1610; sew(stitches(fillCells((a, b) => border(b, a), -1, Math.ceil(W / s2) + 1, 0, 15, TH.a, TH.b), s2, { x: 0, y: hemY, w: W, h: H - hemY, ox: 0, oy: 4 }), 0.4, 2, (q) => q);
    const fy = 1462, head = poster(SP.headline, W - 168, fy - 40 - (y + 70), { gap: 0.06, maxSize: 270 }); wipe(setPoster(head, 84, y + 70 + (fy - 40 - y - 70 - head.h) / 2, W - 168, TH.ink).els, 1.1); rise(footer(fy, { delivery: true, size: 34 }), 1.9); logo(W - 172, 262, 88);
  },
  /* 4 — ستارة: two embroidered panels open like a curtain on the product */
  curtain() {
    clothLayer(); const S = 24, w = 15 * S + 20, n = Math.ceil(H / S) + 1, mk = (x) => stitches(fillCells(border, 0, 15, 0, n, TH.a, TH.b), S, { x, y: -6, w, h: H + 12, ox: 6, oy: 0 }); const show = 7 * S; const a = mk(-(w - show)), b = mk(W - show); a.draw(a.n); b.draw(b.n); const open = (t) => 1 - io(prog(t, 0.15, 1.5));
    const L = show + 34, IW = W - 2 * L, head = poster(SP.headline, IW, 330, { gap: 0.08, maxSize: 250 }), hy = 380; const p = tucked() ? product({ cx: W / 2, bottom: H + 8, w: IW + 30, h: H - hy - head.h - 190 }, { up: 3 }) : product({ cx: W / 2, cy: hy + head.h + 190 + 440, w: IW + 24, h: 860 }); enter(p, 0.5, 1.4, { y: 0, s: 0.86 });
    // the panels hang in front of everything until they part
    for (const [e, sg] of [[a, -1], [b, 1]]) { e.el.style.zIndex = 5; on((t) => { const q = open(t); e.el.style.transform = `translateX(${-sg * q * (W / 2 - show)}px)`; }); }
    wipe(setPoster(head, L, hy, IW, TH.ink, "center").els, 1.4); const c = { cx: W / 2, top: hy + head.h + 34 }; rise([text(SP.por ? SP.name : `${SP.name} <span style="position:static;opacity:.6">|</span> ${priceHtml()}`, { ...c, size: 33, weight: 600, max: IW }), text(SP.por ? `للطلب تواصل عبر الرقم ${ltr(SP.whatsapp)}` : "التوصيل متوفر", { cx: W / 2, top: c.top + 50, size: 29, color: TH.soft, max: IW })], 2); rise([text(ltr(SP.site), { cx: W / 2, top: c.top + 96, size: 31, weight: 600 })], 2.2); logo(W / 2 - 46, 258, 92).style.zIndex = 6;
  },
  /* 5 — تطريز حي: a giant word is sewn while the product arrives under it */
  sewn() {
    clothLayer(); const wd = wordCells(SP.word, TH.a), S = Math.min(Math.floor((W - 110) / wd.w), Math.floor(430 / wd.h)), top = 384; sew(stitches(wd.cells, S, { x: 0, y: 0, w: W, h: H, ox: (W - wd.w * S) / 2, oy: top }), 0, 2.8, (x) => x);
    const wb = top + wd.h * S, head = poster(SP.headline, W - 200, 130, { lines: 1, maxSize: 150 }), hy = wb + 54; wipe(setPoster(head, 100, hy, W - 200, TH.ink, "center").els, 2); const fy = hy + head.h + 46; rise(footer(fy, { delivery: true, size: 34 }), 2.4);
    const t0 = fy + 130, p = tucked() ? product({ cx: W / 2, bottom: H + 8, w: 1060, h: H - t0 }, { up: 3 }) : product({ cx: W / 2, cy: Math.min((t0 + H - 60) / 2, t0 + 470), w: 940, h: Math.min(1000, H - t0 - 90) }); enter(p, 1, 1.2, { y: 380, s: 1.02 }); logo(W / 2 - 46, 258, 92);
  },
};

/* ── scenes (reels and the carousel panorama) ── */
function scene(theme, from, to, light = true) { const d = $("div", { overflow: "hidden" }, stage, "fill"); if (theme) { d.style.background = theme.base; $("div", {}, d, "fill cloth"); if (light) $("div", { opacity: theme === THEMES.cream ? 1 : 0.62 }, d, "fill light"); } if (from != null) on((t) => (d.style.visibility = (t >= from && t < to) || (t === Infinity && to === Infinity) ? "visible" : "hidden")); return d; }
/** the closing card: how to order */
function orderCard(d, s = 0, x0 = 0, w = 1080, top = 300) {
  const cx = x0 + w / 2, wd = wordCells("للطلب", TH.a), S = Math.min(Math.floor((w - 300) / wd.w), 17), y = top + 170, st = stitches(wd.cells, S, { x: cx - (wd.w * S) / 2 - 10, y, w: wd.w * S + 20, h: wd.h * S + 20, ox: 10, oy: 6 }, d); sew(st, s, 0.9, (q) => q);
  const L = logo(cx - 62, top, 124, d); let yy = y + wd.h * S + 64; const a = [L]; const put = (h, o, gap) => { a.push(text(h, { cx, top: yy, color: TH.ink, max: w - 170, ...o }, d)); yy += gap; };
  put(ltr(SP.site), { size: 84, weight: 600 }, 130); put(`واتساب ${ltr(SP.whatsapp)}`, { size: 58, weight: 600 }, 122); const rl = stitches(Array.from({ length: 9 }, (_, i) => [8 - i, 0, TH.b]), 24, { x: cx - 112, y: yy, w: 226, h: 34, ox: 4, oy: 4 }, d); sew(rl, s + 0.5, 0.6, (q) => q); yy += 66;
  put(SP.name, { size: 44, weight: 600, max: w - 200 }, 66); if (!SP.por) put(priceHtml(), { size: 44, color: TH.soft }, 70); put("التوصيل متوفر", { size: 40, color: TH.soft }, 60); rise(a, s + 0.15, 0.08, 0.6, 40); return yy;
}
/** light that travels across the product only */
function glint(p, parent, at, d = 1.1) { const e = $("div", { left: p.x, top: p.y, width: p.w, height: p.h, webkitMaskImage: `url(${CUT.main.src})`, webkitMaskSize: "100% 100%", mixBlendMode: "soft-light", background: "linear-gradient(105deg,transparent 38%,rgba(255,244,214,.95) 50%,transparent 62%)", backgroundSize: "300% 100%" }, parent); on((t) => { const q = prog(t, at, d); e.style.opacity = q > 0 && q < 1 ? 1 : 0; e.style.backgroundPosition = `${110 - q * 120}% 0`; }); return e; }
/** scene change made of crosses: a wave of stitches covers the frame, then unpicks */
function stitchWipe(at, d, theme, dir = 1) {
  const S = 120, c = $("canvas", { zIndex: 50 }, stage); c.width = W; c.height = H; const g = c.getContext("2d"), cells = []; for (let y = 0; y < H / S; y++) for (let x = 0; x < W / S; x++) cells.push([x, y, ((dir > 0 ? W / S - 1 - x : x) + y * 0.8 + ((x * 5 + y * 3) % 4) * 0.5) / (W / S + (H / S) * 0.8 + 1.5)]);
  const sp = tint(theme.a, S); let clean = true; on((t) => { const q = (t - at) / d; if (q <= -1 || q >= 1 || t === Infinity) { if (!clean) { g.clearRect(0, 0, W, H); clean = true; } return; } g.clearRect(0, 0, W, H); clean = false;
    for (const [x, y, o] of cells) { const z = q < 0 ? clamp((1 + q - o * 0.72) / 0.28) : 1 - clamp((q - o * 0.72) / 0.28); if (z <= 0) continue; const k = out(z), r = (S * k) / 2 + 1, X = (x + 0.5) * S, Y = (y + 0.5) * S; g.fillStyle = theme.base; g.fillRect(X - r, Y - r, r * 2, r * 2); const s = sp[(x * 7 + y) % 6], n = s.q.width * k; g.drawImage(s.q, X - n / 2, Y - n / 2, n, n); } });
}

/* ── reels: B = bar length (4 beats); every move lands on the music ── */
const REELS = {
  /* قالب 1 — الغرزة: we start inches from the needle, pull back to a whole star, and the product lands on it */
  needle() {
    const beat = SP.beat, B = beat * 4, T2 = (THEMES[SP.theme2]), T1 = TH; stage.style.perspective = "1900px";
    // A · macro → star → product lands
    const a = scene(null, 0, 2 * B), cam = $("div", { left: -1080, top: -1920, width: 3240, height: 5760, background: TH.base, transformOrigin: "1620px 2780px", transformStyle: "preserve-3d" }, a); $("div", { backgroundSize: "1620px 2880px" }, cam, "fill cloth");
    const S = 108, cs = radial(fillCells(bigStar(8), -16, 17, -27, 27, TH.a, TH.b)), f = stitches(cs, S, { x: 0, y: 0, w: 3240, h: 5760, ox: 1620 - S / 2, oy: 2780 - S / 2 }, cam);
    on((t) => { const q = prog(t, 0, B * 0.98), n = q < 0.5 ? 0.16 * (q / 0.5) : 0.16 + 0.84 * io((q - 0.5) / 0.5); f.draw(f.n * n); const z = 2.5 * (0.43 / 2.5) ** io(clamp(q * 1.02)), d = prog(t, B, B), sh = t > B ? Math.exp(-(t - B) * 9) * Math.sin((t - B) * 60) * 7 : 0; cam.style.transform = `translate(0,${sh}px) rotateX(${38 * (1 - io(q))}deg) rotateZ(${-14 * (1 - io(q))}deg) scale(${z * (1 + 0.05 * d)})`; });
    $("div", {}, a, "fill light");
    const p = tucked() ? product({ cx: W / 2, bottom: 1330, w: 980, h: 930 }, { parent: a, up: 3 }) : product({ cx: W / 2, cy: 820, w: 930, h: 810 }, { parent: a }), g = glint(p, a, B * 1.15, B * 0.6);
    on((t) => { const q = back(prog(t, B - beat * 0.5, beat * 0.5)), d = prog(t, B, B); const tr = `translateY(${-60 * (1 - q)}px) scale(${1.9 - 0.9 * q + 0.03 * d}) rotateY(${-9 + 18 * io(d)}deg)`; p.el.style.transform = tr; g.style.transform = `scale(${1 + 0.03 * d}) rotateY(${-9 + 18 * io(d)}deg)`; p.el.style.opacity = prog(t, B - beat * 0.5, 0.1); });
    const seat = $("div", { left: 0, top: 1270, width: W, height: 650, background: TH.base, overflow: "hidden", boxShadow: "0 -12px 36px rgba(18,8,2,.4)" }, a); $("div", { backgroundPosition: "0 -1270px" }, seat, "fill cloth"); const sm = stitches(Array.from({ length: 24 }, (_, i) => [23 - i, 0, TH.a]), 48, { x: 0, y: 1248, w: W, h: 80, ox: -6, oy: 4 }, a); on((t) => { const y = 760 * (1 - io(prog(t, B, beat))); seat.style.transform = sm.el.style.transform = `translateY(${y}px)`; }); sm.draw(sm.n);
    const h = poster(SP.headline, W - 168, 232, { maxSize: 300 }); wipe(setPoster(h, 84, 1332 + (232 - h.h) / 2, W - 168, TH.ink, "center", a).els, B + beat * 0.8, 0.2, beat); const la = logo(W / 2 - 46, 258, 92, a); on((t) => (la.style.opacity = prog(t, B, 0.3)));
    // B · three close looks, one every two beats, each photo sewn on
    TH = T2; const b = scene(TH, 2 * B, 4 * B), L = SP.photos.length ? SP.photos : [CUT.main], shots = [0, 1, 2, 3].map((i) => L[i % L.length]); const box = $("div", { perspective: "1500px" }, b, "fill");
    shots.forEach((im, i) => { const s = 2 * B + i * beat * 2, e = s + beat * 2, c = $("div", { transformStyle: "preserve-3d" }, box, "fill"), w = 880, hh = 968, pt = patch(im, (W - w) / 2, 392, w, hh, 44, TH.a, focus(), c), zoom = i >= L.length ? 1.7 : 1.05, px = [0, -24, 24, 0][i], py = [-14, 16, -16, 0][i];
      on((t) => { const v = t >= s - 0.01 && t < e + (i === 3 ? 9 : 0.28), q = out(prog(t, s, beat * 0.9)), x = io(prog(t, e - 0.02, 0.28)), k = prog(t, s, beat * 2); c.style.visibility = v ? "inherit" : "hidden"; c.style.zIndex = i; c.style.transform = `translate3d(${(i % 2 ? -1 : 1) * (1 - q) * 1100}px,0,0) rotateY(${(i % 2 ? 1 : -1) * 34 * (1 - q)}deg) rotateZ(${(i % 2 ? 2.2 : -2.2) * q}deg) scale(${1 - 0.06 * (i === 3 ? 0 : x)})`; pt.im.style.transformOrigin = focus(); pt.im.style.transform = `scale(${zoom + 0.07 * k}) translate(${px * (k - 0.5)}px,${focus() === "50% 0%" ? 0 : py * (k - 0.5)}px)`; }); pt.st.draw(pt.st.n); on((t) => pt.st.draw(t === Infinity ? pt.st.n : pt.st.n * prog(t, s, beat))); });
    const sub = poster(SP.subline, W - 200, 130, { maxSize: 120 }); wipe(setPoster(sub, 100, 1412, W - 200, TH.ink, "center", b).els, 2 * B + beat, 0.2, beat); logo(W / 2 - 42, 256, 84, b);
    // C · the word, sewn across the frame; the product crosses in front of it
    TH = T1; const c = scene(TH, 4 * B, 5 * B), wd = wordCells(SP.word, TH.a), SS = Math.min(Math.floor((W - 90) / wd.w), 30), wst = stitches(wd.cells, SS, { x: 0, y: 330, w: W, h: wd.h * SS + 60, ox: (W - wd.w * SS) / 2, oy: 10 }, c); on((t) => { wst.draw(wst.n * prog(t, 4 * B, beat * 1.6)); wst.el.style.transform = `translateX(${30 - 60 * prog(t, 4 * B, B)}px) scale(1.02)`; });
    const p3 = tucked() ? product({ cx: W / 2, bottom: H + 8, w: 1060, h: H - 350 - wd.h * SS }, { parent: c, up: 3 }) : product({ cx: W / 2, cy: 1130, w: 960, h: 980 }, { parent: c }); on((t) => { const q = out(prog(t, 4 * B + beat * 0.5, beat * 1.3)), k = prog(t, 4 * B, B); p3.el.style.transform = `translate(${-26 + 52 * k}px,${900 * (1 - q)}px) rotate(${SP.kind === "flat" ? 6 * (1 - q) - 2 : 0}deg) scale(${1 + 0.05 * k})`; });
    // D · order
    TH = T2; const d = scene(TH, 5 * B, Infinity); orderCard(d, 5 * B + beat * 0.2, 0, W, 372); const rail = stitches(fillCells((x, y) => border(y, x), -1, 40, 0, 15, TH.a, TH.b), 28, { x: 0, y: 1600, w: W, h: 420, ox: 0, oy: 4 }, d); sew(rail, 5 * B, 1.4, (q) => q);
    stitchWipe(2 * B, 0.36, T2); stitchWipe(4 * B, 0.36, T1, -1); stitchWipe(5 * B, 0.36, T2);
    TH = T1;
  },
  /* قالب 2 — الممر: embroidered curtains tear open and one camera move walks through hanging pieces to the product */
  walk() {
    const beat = SP.beat, B = beat * 4, T1 = TH, T2 = THEMES[SP.theme2], F = 1100, GAP = 1500, E = 5 * B;
    const world = $("div", { overflow: "hidden", perspective: F + "px", perspectiveOrigin: "50% 46%", background: TH.base }, stage, "fill"); on((t) => (world.style.visibility = t < E ? "visible" : "hidden")); $("div", {}, world, "fill cloth"); $("div", {}, world, "fill light");
    const vg = $("div", { background: "radial-gradient(80% 60% at 50% 46%,transparent 40%,rgba(10,4,0,.5))" }, world, "fill"), cam = $("div", { transformStyle: "preserve-3d" }, world, "fill");
    const at = (z, x = 0, y = 0, ry = 0) => $("div", { left: 0, top: 0, width: W, height: H, transformStyle: "preserve-3d", transform: `translate3d(${x}px,${y}px,${-z}px) rotateY(${ry}deg)` }, cam);
    // z stops: product glimpse, two lines of type, photos left/right, product at the end
    const stops = [0, GAP, GAP * 2, GAP * 3, GAP * 4]; const pieces = [];
    const g1 = at(stops[0] + 250), p1 = product(tucked() ? { cx: W / 2, cy: 960, w: 940, h: 1240 } : { cx: W / 2, cy: 900, w: 940, h: 1080 }, { parent: g1 }); pieces.push([g1, stops[0] + 250, -1]);
    const words = SP.headline.split(" "), cut = Math.ceil(words.length / 2), lines = [words.slice(0, cut).join(" "), words.slice(cut).join(" ")].filter(Boolean);
    lines.forEach((l, i) => { const z = stops[1] - 150 + i * 170, e = at(z, 0, lines.length > 1 ? (i ? 190 : -190) : 0), h = poster(l, W - 140, 460, { lines: 1, maxSize: 470 }); setPoster(h, 70, 900 - h.h / 2, W - 140, i ? TH.ink : TH.b === "#55301A" ? TH.ink : TH.ink, "center", e); pieces.push([e, z, 0, 2600, 1]); });
    const ph = SP.photos.length ? SP.photos : [CUT.main]; [0, 1, 2].forEach((i) => { const z = stops[2] + i * 640, e = at(z, [170, -170, 150][i], [-40, 40, -10][i], [-24, 24, -18][i]), q = patch(ph[(i + 1) % ph.length], 122, 360, 836, 1012, 44, TH.a, focus(), e); q.st.draw(q.st.n); pieces.push([e, z, i % 2 ? -1 : 1, 1330]); });
    const zEnd = stops[4] + 700, g5 = at(zEnd), sf = stitches(radial(fillCells(bigStar(7), -14, 15, -20, 9, TH.a, TH.b)), 50, { x: -200, y: -200, w: W + 400, h: H + 400, ox: W / 2 + 200 - 25, oy: 1060 - 25 }, g5); const g6 = at(zEnd - 120), p5 = product(tucked() ? { cx: W / 2, cy: 900, w: 820, h: 1000 } : { cx: W / 2, cy: 850, w: 820, h: 860 }, { parent: g6 }); pieces.push([g5, zEnd], [g6, zEnd - 120]); sew(sf, 4 * B - beat, beat * 3.4);
    // camera: hold · rush · drift · rush … each rush lands on a bar
    const key = [[0, -500], [B * 0.35, -120], [B * 0.95, 40], [B * 1.3, stops[1] - 330], [B * 1.9, stops[1] - 200], [B * 2.25, stops[2] - 420], [B * 2.6, stops[2] - 260], [B * 2.9, stops[2] + 270], [B * 3.2, stops[2] + 420], [B * 3.45, stops[2] + 920], [B * 3.75, stops[2] + 1080], [B * 4.2, zEnd - 560], [E, zEnd - 300]];
    const camZ = (t) => { if (t >= E) return key.at(-1)[1]; let i = 0; while (i < key.length - 2 && t > key[i + 1][0]) i++; const [a, za] = key[i], [b, zb] = key[i + 1], m = (j) => j <= 0 || j >= key.length - 1 ? 0 : (key[j + 1][1] - key[j - 1][1]) / (key[j + 1][0] - key[j - 1][0]), h = b - a, u = clamp((t - a) / h); return (2 * u ** 3 - 3 * u ** 2 + 1) * za + (u ** 3 - 2 * u ** 2 + u) * h * m(i) + (-2 * u ** 3 + 3 * u ** 2) * zb + (u ** 3 - u ** 2) * h * m(i + 1); };
    on((t) => { const z = camZ(Math.min(t, E)); cam.style.transform = `translate3d(${Math.sin(t === Infinity ? 0 : t * 0.9) * 22}px,${Math.cos(t === Infinity ? 0 : t * 0.7) * 14}px,${z}px) rotateZ(${Math.sin(t === Infinity ? 0 : t * 0.6) * 0.7}deg)`; for (const [e, pz, side = 0, far = 3200, type] of pieces) { const d = pz - z, u = clamp((60 - d) / 620); e.style.visibility = d < -F + 180 ? "hidden" : "inherit"; e.style.opacity = clamp((far - d) / 160) * (type ? clamp((d + 420) / 300) : 1); e.style.translate = `${side * u * u * 1500}px 0`; e.style.rotate = side ? `y ${-side * u * 50}deg` : "none"; } /* passing pieces swing out of the lens instead of dissolving */ });
    const h2 = poster(SP.subline, W - 200, 130, { maxSize: 130 }); wipe(setPoster(h2, 100, 1420, W - 200, TH.ink, "center", world).els, 4 * B + beat * 1.2, 0.2, beat);
    // curtains over the lens: shut for a breath, then they tear open on the second beat
    const S = 36, n = Math.ceil(H / S) + 1, mk = (x, fl) => { const d = $("div", { left: x, top: 0, width: W / 2, height: H, background: T2.base, overflow: "hidden", boxShadow: "0 0 60px rgba(0,0,0,.6)", zIndex: 5 }, stage); $("div", {}, d, "fill cloth"); const st = stitches(fillCells((a, b) => border(fl ? 14 - a : a, b), 0, 15, 0, n, T2.a, T2.b), S, { x: 0, y: -8, w: W / 2, h: H + 16, ox: 2, oy: 0 }, d); return [d, st]; };
    const [l, ls] = mk(0), [r, rs] = mk(W / 2, 1); on((t) => { const s = 0.3 + 0.7 * prog(t, 0, beat * 0.85), q = io(prog(t, beat, beat * 1.15)), w = (1 - q) * Math.sin(t === Infinity ? 0 : t * 7) * 1.5; ls.draw(ls.n * s); rs.draw(rs.n * s); l.style.transform = `translateX(${-q * 600}px) skewX(${q * 7 + w}deg)`; r.style.transform = `translateX(${q * 600}px) skewX(${-q * 7 - w}deg)`; l.style.visibility = r.style.visibility = q >= 1 ? "hidden" : "visible"; });
    const lg = logo(W / 2 - 46, 258, 92); on((t) => (lg.style.visibility = t < E && t > beat * 2 ? "visible" : "hidden"));
    TH = T2; const d = scene(TH, E, Infinity); orderCard(d, E + beat * 0.2, 0, W, 372); const rail = stitches(fillCells((x, y) => border(y, x), -1, 40, 0, 15, TH.a, TH.b), 28, { x: 0, y: 1600, w: W, h: 420, ox: 0, oy: 4 }, d); sew(rail, E, 1.4, (q) => q); stitchWipe(E, 0.36, T2); TH = T1;
  },
};
/* covers: the same language, everything that matters inside the centre 4:5 that the profile grid shows */
const COVERS = {
  needle() { clothLayer(); const head = poster(SP.headline, W - 150, 330, { gap: 0.05, maxSize: 330 }), hy = 1560 - head.h, floor = hy - 62; sew(starField(W / 2, 860, 56, 8, hy - 40), 0, 1); const { p } = hero({ cx: W / 2, w: 960, h: floor - 34 - 390 }, floor); void p; setPoster(head, 75, hy, W - 150, TH.ink, "center"); logo(W / 2 - 46, 262, 92); text(ltr(SP.site), { cx: W / 2, top: 1590, size: 34, weight: 600 }); },
  walk() { clothLayer(); const S = 30, w = 15 * S + 20, n = Math.ceil(H / S) + 1, show = 8 * S; for (const x of [-(w - show), W - show]) { const a = stitches(fillCells(border, 0, 15, 0, n, TH.a, TH.b), S, { x, y: -6, w, h: H + 12, ox: 6, oy: 0 }); a.draw(a.n); } const head = poster(SP.headline, W - 2 * show - 50, 360, { gap: 0.05, maxSize: 300 }), hy = 380; setPoster(head, show + 25, hy, W - 2 * show - 50, TH.ink, "center"); const t0 = hy + head.h + 40; tucked() ? product({ cx: W / 2, bottom: H + 8, w: 900, h: H - t0 }, { up: 3 }) : product({ cx: W / 2, cy: (t0 + 1560) / 2, w: 860, h: 1560 - t0 }); logo(W / 2 - 46, 262, 92); text(ltr(SP.site), { cx: W / 2, top: tucked() ? hy + head.h - 4 : 1600, size: 34, weight: 600 }); },
};

/* ── carousel: one long piece of cloth, cut into slides (slide 1 is the left-most; you swipe along the cloth) ── */
const CAROUSELS = {
  pano() {
    const N = SP.slides, P = 1080; clothLayer(); stage.querySelectorAll(".light").forEach((e) => e.remove()); for (let i = 0; i < N; i++) $("div", { left: i * P, top: 0, width: P, height: H, opacity: 0.0 });
    const hem = 24, hy = H - 158, x = (i) => i * P; const r = stitches(fillCells((a, b) => border(b, a), -1, Math.ceil(W / hem) + 1, 0, 8, TH.a, TH.b), hem, { x: 0, y: hy, w: W, h: 158, ox: 0, oy: 6 }); r.draw(r.n);
    // 1→2: the star and the product cross the first cut, so the first slide pulls the thumb
    const cx = 900, S = 40, sy = 760, f = stitches(radial(fillCells((a, b) => (star(a, b, 7) ? 1 : a || b ? 0 : 2), -15, 16, -15, 11, TH.a, TH.b)), S, { x: 0, y: 0, w: 2160, h: H, ox: cx - S / 2, oy: sy - S / 2 }); f.draw(f.n);
    const fl = tucked() ? hy + 20 : hy - 26, head = poster(SP.headline, 462, 300, { gap: 0.05, maxSize: 210 }); setPoster(head, 84, 160, 462, TH.ink, "left"); logo(84, 48, 84); text(ltr(SP.site), { left: 186, top: 69, size: 31, weight: 600 });
    product({ cx: 880, bottom: fl, w: 760, h: fl - 400 }); if (tucked()) { const q = $("div", { left: 0, top: hy, width: 2160, height: 158, background: TH.base, boxShadow: "0 -8px 26px rgba(18,8,2,.4)", overflow: "hidden" }); $("div", { backgroundPosition: `0 ${-hy}px` }, q, "fill cloth"); stage.append(r.el); }
    const site = (right) => text(ltr(SP.site), { right, top: 1108, size: 31, weight: 600 });
    // 2: name and what it is
    const R2 = x(2) - 76, nm = poster(SP.name, 480, 330, { gap: 0.08, maxSize: 150 }); setPoster(nm, R2 - 480, 250, 480, TH.ink); wrap(SP.subline, { right: R2, top: 250 + nm.h + 50, width: 430, size: 40, color: TH.soft }); site(R2);
    // 3→4: real photographs, sewn on; the second one crosses the cut
    const ph2 = SP.photos, A = patch(ph2[0], x(2) + 76, 84, 748, 968, 44, TH.a); A.st.draw(A.st.n); text(ltr(SP.site), { left: x(2) + 76, top: 1108, size: 31, weight: 600 }); const four = N > 4, Bp = patch(ph2[1 % ph2.length], x(2) + 912, 212, 616, 880, 44, TH.b); if (!four) { Bp.el.remove(); Bp.st.el.remove(); } else Bp.st.draw(Bp.st.n);
    // 4: the facts
    if (four) { const R4 = x(4) - 76, w4 = 410; let y = 250; for (const [big, small] of SP.facts.slice(0, 3)) { const b = poster(big, w4, 190, { maxSize: 104 }); setPoster(b, R4 - w4, y, w4, TH.ink); y += b.h + 22; if (small) y += wrap(small, { right: R4, top: y, width: w4, size: 34, color: TH.soft }); y += 52; } site(R4); }
    // 5: order
    orderCard(stage, 0, x(N - 1), P, 96);
  },
};
function wrap(html, { right, top, width, size, color }) { const e = $("div", { top, width, fontSize: size, lineHeight: "1.6", color, left: right - width, textAlign: "right" }, stage, "", html); return e.offsetHeight; }

async function build(spec) {
  SP = spec; W = spec.w; H = spec.h; TH = THEMES[spec.theme]; anims = []; stage.innerHTML = ""; stage.style.perspective = "none"; Object.assign(stage.style, { width: W + "px", height: H + "px" });
  if (!sprites.length) { await loadSprites(); await Promise.all(["100px Rakkas", "900 100px Kufi", "500 30px Plex", "600 30px Plex"].flatMap((f) => [document.fonts.load(f, "فلسطين"), document.fonts.load(f, "TL")])); LINEN = await img("assets/linen.jpg"); await img("assets/logo.jpg"); }
  CUT = {}; if (spec.cut) CUT.main = await img(spec.cut); SP.photos = await Promise.all((spec.photos ?? []).map(img)); SP.photo = SP.photos[0];
  ({ feed: COMPS, story: STORIES, reel: REELS, cover: COVERS, carousel: CAROUSELS })[spec.format][spec.comp](); seek(Infinity); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}
function seek(t) { for (const a of anims) a(t); }
