// Section dividers: the rope itself writes the word, the dots are real products, then the rope underlines the sentence and leaves for the next page.
import { words, W } from "./lib-letters.mjs";
export const THIN = 2.7;
/** ramp from the thin travelling rope to the thick writing rope (or back) over a list of [x,y,z] */
export const ramp = (pts, a, b) => pts.map((p, i) => [p[0], p[1], p[2] ?? 1.2, a + ((b - a) * (i + 1)) / pts.length]);
const thin = (...p) => p.map(([x, y, z]) => [x, y, z ?? 1.2]);
export const string = (x, y0, y1, dx = 0) => ({ pts: [[x + dx, y0, 1.4], [x + dx * 0.5, (y0 + y1) / 2, 1.2], [x, y1, 0.8]], w: 0.62, smooth: 0.3 });
export const dividers = ({ at, S, qr }) => {
  const block = (key, line, links, { x = 269, w = 180, y = 146, mid = false, big = 31 } = {}) => at(x, y, w, `<h2 style="font-size:${big}pt">${line}</h2>`, `dv ${mid ? "mid" : ""}`) + at(x, y + 27, w, `<h4>${S[key].name}</h4><p class="links">${links.map(([t, id]) => `<a href="#${id}">${t}</a>`).join("<i>·</i>")}</p>`, `dv ${mid ? "mid" : ""}`) + qr(S[key].url);
  return {
    clothing: { id: "d-clothing", in: 254, out: 283, dark: true, divider: true, scene: { bg: { color: "#697049", kind: "linen", light: { box: [150, -20, 90, 150], skew: 0.42, k: 0.16, soft: 34 } }, items: [{ cut: "dot-tatreez", x: 222, y: 120, h: 21, flat: 1 }] },
      rope: [ramp([[254, 12], [254.4, 20]], THIN, W * 0.8), words.lbs(), ramp([[78.4, 84, 1.6], [76, 76, 2], [70, 71.6, 2.2], [62, 73, 2], [56, 82, 1.8]], W, THIN), thin([52.5, 100], [53, 124], [60, 147], [76, 161], [106, 167.4], [160, 168.4], [222, 168], [263, 168.2], [277, 171.6], [282.6, 184])],
      html: block("clothing", "نلبسُ الحكايةَ، غرزةً غرزة", [["أثواب", "thobe-hero"], ["هوديات", "hoodie"], ["شالات وكوفيات", "shawl"]]) },
    accessories: { id: "d-accessories", in: 62, out: 232, divider: true, scene: { bg: { color: "#EFE3CF", kind: "plaster", light: { box: [20, 30, 120, 150], skew: 0.3, k: 0.1, soft: 26 } }, items: [{ cut: "dot-gold", x: 86, y: 26, h: 27, hang: 1 }, { cut: "dot-key", x: 112, y: 27, h: 25, hang: 1 }, { cut: "dot-flag", x: 160, y: 114, h: 26, hang: 1 }, { cut: "dot-steel", x: 139, y: 114, h: 27, hang: 1 }] },
      rope: [thin([64.6, 12.6], [73, 16.4], [92, 16.8], [130, 15.6], [172, 14.6], [196, 17], [207.5, 25]), ramp([[211, 36], [212.6, 46], [213, 56]], THIN, W), words.hlya(), ramp([[116.6, 97, -0.4], [121, 108, -0.2]], W, 3.6), thin([121.6, 120], [114, 134], [100, 146], [91, 156], [93, 165.6], [110, 168.6], [160, 168.6], [205, 168], [222, 172], [230.6, 186])],
      threads: [string(86.4, 17.6, 27), string(108.6, 16.8, 28.4), string(115.6, 16.6, 28.6), string(161, 105, 115), string(139.4, 105, 114.6)],
      html: block("accessories", "وطنٌ صغير، نحمله أينما ذهبنا", [["قلائد", "necklaces"], ["ميداليات", "keychains"], ["محافظ", "wallets"], ["مسابح", "tasbih"]], { x: 250, w: 170, mid: true }) },
    decor: { id: "d-decor", in: 60, out: 283, divider: true, scene: { bg: { color: "#D9BD93", kind: "plaster", light: { box: [60, -10, 150, 170], shape: "arch", skew: 0.25, k: 0.13, soft: 22 } }, items: [{ cut: "c7bcf2be-1", x: 255, y: 102, h: 23, hang: 1 }, { cut: "13fbdd4d-1", x: 231, y: 103, h: 20, hang: 1 }, { cut: "36836265-2", x: 212.6, y: 103, h: 20, hang: 1 }, { cut: "d8e0cc2d-5", x: 124, y: 57, h: 30, hang: 1 }, { cut: "a1d1cd50-3", x: 103, y: 58, h: 29, hang: 1 }] },
      rope: [thin([62.4, 10], [72, 14.6], [100, 15.6], [160, 15.6], [220, 15.6], [262, 16], [279, 20], [287, 33], [287, 48], [280.6, 58]), words.byt(), ramp([[45, 57, 1.6], [42.6, 50.4, 2], [36.6, 47.6, 2], [30.6, 52, 2]], W, THIN), thin([27, 66], [26, 96], [28, 128], [36, 151], [54, 163.6], [86, 168.4], [160, 168.6], [222, 168], [263, 168.2], [277, 171.6], [282.6, 184])],
      threads: [string(126.6, 16.4, 58), string(103, 16.4, 59), string(254.8, 95.6, 103), string(231, 93.6, 104), string(212.6, 94.6, 104)],
      html: block("decor", "في كلِّ زاويةٍ، شيءٌ من البلاد", [["مجسمات", "dome"], ["لوحات", "frames"], ["مرايا", "mirrors"]]) },
    games: { id: "d-games", in: 225, out: 240, dark: true, divider: true, scene: { bg: { color: "#404C2C", kind: "plaster", light: { box: [70, 10, 130, 170], skew: 0.5, k: 0.2, soft: 30 } }, items: [{ cut: "dot-puzzle", x: 104, y: 111, h: 28, hang: 1 }] },
      rope: [ramp([[225.6, 14], [230, 22], [238, 25.6]], THIN, W), words.lab(), ramp([[43, 59, 1.6], [40.6, 52.4, 2], [34.6, 50, 2], [29, 54.6, 2]], W, THIN), thin([25.6, 68], [25, 98], [27, 128], [36, 151], [54, 163.6], [86, 168.4], [150, 168.6], [208, 168], [228, 172], [238, 186])],
      threads: [string(101, 104, 112.6), string(117, 103.6, 113)],
      html: block("games", "هكذا يحفظُ الصغارُ خريطةَ البلاد", [["بازل", "puzzles"], ["ألعاب عائلية", "game-hero"]], { x: 235, w: 170, mid: true }) },
    food: { id: "d-food", in: 194, out: 283, dark: true, divider: true, scene: { bg: { color: "#6E3A1E", kind: "plaster", light: { box: [40, 0, 110, 150], skew: 0.42, k: 0.24, soft: 26 } }, items: [{ cut: "2633101a-1", x: 241.6, y: 82.6, h: 18.4, flat: 1 }, { cut: "c0838d7d-1", x: 99.4, y: 86, h: 19, flat: 1 }] },
      rope: [ramp([[194.2, 14], [195, 22]], THIN, W), words.tam(), ramp([[65.6, 146], [62.4, 153], [64, 160.6]], W, THIN), thin([76, 166.6], [106, 168.6], [170, 168.6], [222, 168], [263, 168.2], [277, 171.6], [282.6, 184])],
      html: block("palestinian-food", "رائحةُ البيت، قبل أن نصل إليه", [["مفتول", "maftoul"], ["ورق عنب", "dawali"], ["حلويات", "cakes"]]) },
  };
};
