// Way-points for the one vertical rope. Page i sits under page i-1; both sides of an edge read the SAME x and are vertical there.
export const arc = (cx, cy, rx, ry, a0, a1, n = 24, z = 0.4, z1 = z) => Array.from({ length: n + 1 }, (_, i) => { const t = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + rx * Math.cos(t), cy - ry * Math.sin(t), z + ((z1 - z) * i) / n]; });
export const bez = (a, b, c, d, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [0, 1].map((k) => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k]); });
/** same pointed arch as compose.py's window, walked from (xl,yb) over the apex to (xr,yb); o = distance outside it */
export const archPath = (x, y, w, h, o = 0, n = 10) => { const X = x - o, Y = y - o * 1.25, Wd = w + 2 * o, r = Math.min(w * 0.62, h * 0.7) + o * 1.1, P = (a, b) => [X + a * Wd, Y + b * r]; return [...bez(P(0, 1), P(0, 0.45), P(0.27, 0.14), P(0.5, 0), n), ...bez(P(0.5, 0), P(0.73, 0.14), P(1, 0.45), P(1, 1), n).slice(1)]; };
export const leaf = (p, deg, len, w = 0.3) => { const a = (deg * Math.PI) / 180, R = (x, y) => [p[0] + x * Math.cos(a) + y * Math.sin(a), p[1] - x * Math.sin(a) + y * Math.cos(a)], tip = R(len, 0); return [...bez(p, R(len * 0.25, len * w), R(len * 0.75, len * w), tip, 12), ...bez(tip, R(len * 0.75, -len * w), R(len * 0.25, -len * w), p, 12).slice(1)]; };
/** steel hanger hook over the rope at (x,y) */
export const hook = (x, y, down = 17) => [[x, y + down], [x, y + 9], [x + 0.1, y + 5], [x + 1.7, y + 2.6], [x + 3.1, y + 0.4], [x + 2.5, y - 2.3], [x, y - 3.5], [x - 2.5, y - 2.5], [x - 3.2, y - 0.2], [x - 3, y + 1]];
/** joins[i] = x where page i is entered; parts: arrays [x,y,z?,w?] with optional .b (1 behind products, 2 through the needle, 3 under the cloth) */
export function ropePoints(pages, joins) {
  return pages.map((pg, i) => { const pt = (p, b = 0) => ({ x: p[0], y: p[1], z: p[2] ?? pg.z ?? 0.6, ...(p[3] ? { w: p[3] } : {}), b }), E = (x, y) => ({ x, y, z: 0.8, b: 0 });
    return [...(i ? [E(joins[i], 0), E(joins[i], 7)] : []), ...pg.rope.flatMap((s) => (s.b === undefined ? s : s.p).map((p) => pt(p, s.b ?? 0))), ...(joins[i + 1] === undefined ? [] : [E(joins[i + 1], 203), ...(i === pages.length - 1 ? [E(joins[i + 1], 214)] : [])])]; });
}
// ---- tatreez: a mirrored chest panel on a grid of cross stitches
const star = (a, b) => { a = Math.abs(a); b = Math.abs(b); const m = Math.max(a, b), n = Math.min(a, b); return m <= 7 && n > 0 && n < m && m + n <= 10 ? (m + n >= 9 || m === 7 ? 1 : 2) : m === 0 ? 3 : 0; };
const TREE = [1, 1, 3, 5, 3, 5, 7, 5, 7, 9, 7, 9, 11, 1, 1, 5];
export function panel(x0, y0, c, cols = 45, rows = 60) {
  const C = { t: "#C98A55", d: "#A65A30", w: "#F0E2CB", r: "#A3322A", g: "#8E9A66" }, out = [], mid = (cols - 1) / 2;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = Math.abs(i - mid), e = mid - a, dn = Math.hypot(a / 9.4, j / 11.5); let k = null; const top = j, bot = rows - 1 - j;
    if (dn < 1) continue;                                                       // neck opening
    if (dn < 1.16) k = "w"; else if (dn < 1.3) k = null; else if (e === 0 || bot === 0 || top === 0) k = "t";
    else if (e === 1 || bot === 1 || top === 1) k = null;
    else if (e <= 6) { const v = (j + 300 - 2) % 8, z = Math.abs(v - 4); k = e - 2 === z ? "r" : e - 2 === 4 - z && z !== 2 ? "w" : e === 4 && v === 4 ? "t" : null; if (e === 6 && k === null) k = null; }
    else if (e === 7) k = "d"; else if (e === 8) k = null;
    else if (bot <= 8) { const v = i - mid, u = ((v % 8) + 12) % 8 - 4; const q = Math.abs(u) + Math.abs(bot - 5); k = bot === 2 || bot === 8 ? "d" : q === 2 ? "w" : q === 0 ? "r" : Math.abs(u) === 4 && Math.abs(bot - 5) <= 1 ? "t" : null; }
    else if (bot === 9) k = null;
    else { // body: star, two cypresses, star ... mirrored
      const y = j - 13, b = Math.floor(y / 19), v = y - b * 19; const S = star(i - mid, v - 8); k = S === 1 ? "t" : S === 2 ? (b % 2 ? "w" : "r") : S === 3 ? "w" : null;
      if (!k) { const u = a - 10.5 + (cols % 2 ? 0.5 : 0) - 0.0; const du = Math.abs(a - 12), row = v; if (row >= 0 && row < 16 && du <= 2.5 && (TREE[row] - 1) / 2.6 >= du) k = row >= 13 ? "d" : (row + du) % 3 === 0 ? "w" : "g"; void u; }
      if (!k && v === 17) k = a % 2 === 0 ? "d" : null; if (y < 0) { k = null; if (j >= 3 && (i + j) % 6 === 0 && (i - j + 600) % 6 === 0) k = "t"; }
    }
    if (k) out.push([+(x0 + (i + 0.5) * c).toFixed(2), +(y0 + (j + 0.5) * c).toFixed(2), c, C[k]]);
  }
  return out;
}
/** a loop thrown by the rope while it keeps falling: comes down at x=cx+r, turns once, leaves at the same x lower down (dir -1 = loop to the right) */
export const loop = (cx, cy, r, drift = 9, dir = 1, z = 1, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const k = i / n, t = -k * 2 * Math.PI; return [cx + dir * r * Math.cos(t), cy - r * Math.sin(t) + (k - 0.5) * 2 * drift, z + 2.2 * k]; });
/** heart from the cusp (cx,cy) round the left lobe, the tip, the right lobe and back */
export const heart = (cx, cy, s, n = 44, z = 1) => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * 2 * Math.PI, u = 16 * Math.sin(t) ** 3, v = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t); return [cx - u * s, cy + (5 - v) * s * 0.94, z + 1.6 * (i / n)]; });
