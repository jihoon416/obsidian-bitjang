// Builds the raster launcher assets from the source illustration (a 1254x1254 PNG
// on a flat dark background; the source is NOT part of the public tree).
//   node build-assets.cjs <art.png> [outdir-for-checks]
// Writes (relative to the repository root, i.e. ../..):
//   android/res/drawable-nodpi/ic_launcher_foreground.png  432x432 RGBA, symbol keyed out
//   android/icon/store-icon-512.png                        512x512 RGBA (opaque), Play listing
//   assets/bitjang-social.png                              1280x640 RGB
//   assets/bitjang-hero.png                                640x640 RGB
// Every PNG is re-encoded from decoded pixels with only IHDR, sRGB, IDAT and IEND
// chunks, so no metadata of the generator tool (e.g. C2PA "caBX") survives.
// Needs only node (zlib is built in). No other tools.
const fs = require("fs"), path = require("path");
const { decode, encode } = require("./png.cjs");
const { keyArt } = require("./key.cjs");

const ROOT = path.resolve(__dirname, "../..");
const art = process.argv[2];
if (!art) { console.error("usage: node build-assets.cjs <art.png>"); process.exit(2); }
const src = decode(art);
const K = keyArt(src);
const { w: W0, h: H0, data: D0 } = K.img;
const bg = K.bg;                       // [14,21,32] sampled from the art corners
const hex = "#" + bg.map(v => v.toString(16).padStart(2, "0")).join("").toUpperCase();

// symbol extent (alpha > 50%)
let x0 = W0, x1 = 0, y0 = H0, y1 = 0;
for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) if (D0[(y * W0 + x) * 4 + 3] > 127) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
const CX = (x0 + x1 + 1) / 2;          // horizontal centre of the symbol (bar ends)
const CY = 660;                         // optical centre: just below the middle of the bar
// Safe zone = circle of 66 dp diameter inside the 108 dp canvas. Scale so that the
// farthest symbol pixel (bottom door corners) is 33 dp - 0.3 dp from the centre.
let maxR = 0;
for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) if (D0[(y * W0 + x) * 4 + 3] > 20) maxR = Math.max(maxR, Math.hypot(x + 0.5 - CX, y + 0.5 - CY));
const DP = (33 - 0.3) / maxR;           // dp per source pixel
console.log(`bg ${hex} bbox ${x1 - x0 + 1}x${y1 - y0 + 1} centre ${CX},${CY} maxR ${maxR.toFixed(1)}px  scale ${DP.toFixed(5)} dp/px  symbol ${((x1 - x0 + 1) * DP).toFixed(1)}x${((y1 - y0 + 1) * DP).toFixed(1)} dp`);

// area-weighted (box) resampling of premultiplied RGBA, separable
function weights(n, outN, scale, off, c) { // out pixel X covers source [(X-off)/scale+c, (X+1-off)/scale+c)
  const res = [];
  for (let X = 0; X < outN; X++) {
    const a = (X - off) / scale + c, b = (X + 1 - off) / scale + c, ws = [];
    const i0 = Math.max(0, Math.floor(a)), i1 = Math.min(n - 1, Math.ceil(b) - 1);
    for (let i = i0; i <= i1; i++) { const o = Math.min(b, i + 1) - Math.max(a, i); if (o > 0) ws.push([i, o / (b - a)]); }
    res.push(ws);
  }
  return res;
}
function render(outW, outH, scale, offX, offY, bgColor) { // offX/offY: output position of source point (CX,CY)
  const wx = weights(W0, outW, scale, offX, CX), wy = weights(H0, outH, scale, offY, CY);
  const tmp = new Float32Array(outW * H0 * 4);
  for (let y = 0; y < H0; y++) for (let X = 0; X < outW; X++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (const [i, wt] of wx[X]) { const o = (y * W0 + i) * 4, al = D0[o + 3] / 255 * wt; r += D0[o] * al; g += D0[o + 1] * al; b += D0[o + 2] * al; a += al; }
    const t = (y * outW + X) * 4; tmp[t] = r; tmp[t + 1] = g; tmp[t + 2] = b; tmp[t + 3] = a;
  }
  const out = Buffer.alloc(outW * outH * 4);
  for (let Y = 0; Y < outH; Y++) for (let X = 0; X < outW; X++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (const [j, wt] of wy[Y]) { const t = (j * outW + X) * 4; r += tmp[t] * wt; g += tmp[t + 1] * wt; b += tmp[t + 2] * wt; a += tmp[t + 3] * wt; }
    const o = (Y * outW + X) * 4;
    if (bgColor) { // composite over the flat background colour
      out[o] = Math.round(r + bgColor[0] * (1 - a)); out[o + 1] = Math.round(g + bgColor[1] * (1 - a)); out[o + 2] = Math.round(b + bgColor[2] * (1 - a)); out[o + 3] = 255;
    } else if (a > 0) { out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); out[o + 3] = Math.round(Math.min(1, a) * 255); }
  }
  return { w: outW, h: outH, data: out };
}
const put = (rel, img, alpha) => { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); encode(img, f, alpha); console.log("wrote", rel, fs.statSync(f).size, "bytes"); };

// 1. adaptive foreground: 432 px = 108 dp x 4 (xxxhdpi)
const fg = render(432, 432, DP * 4, 216, 216, null);
put("android/res/drawable-nodpi/ic_launcher_foreground.png", fg, true);
// checks on the delivered layer
let far = 0, dark = 0, partial = 0;
for (let y = 0; y < 432; y++) for (let x = 0; x < 432; x++) {
  const o = (y * 432 + x) * 4, a = fg.data[o + 3];
  if (a > 0) far = Math.max(far, Math.hypot(x + 0.5 - 216, y + 0.5 - 216) / 4);
  if (a > 0 && a < 250) { partial++; const Y = 0.299 * fg.data[o] + 0.587 * fg.data[o + 1] + 0.114 * fg.data[o + 2]; if (Y < 70) dark++; }
}
console.log(`foreground: farthest non-transparent pixel ${far.toFixed(2)} dp from centre (limit 33); partial-alpha px ${partial}, of which dark(Y<70): ${dark}`);

// 2. Play store icon: same symbol, 1.15x larger than in the adaptive foreground (Play
//    masks only the corners; the keyline is looser than the launcher circle).
const STORE = 1.15;
put("android/icon/store-icon-512.png", render(512, 512, DP * (512 / 108) * STORE, 256, 256, bg), true);
console.log(`store icon: symbol width ${(((x1 - x0 + 1) * DP * STORE) / 108 * 100).toFixed(1)}% of the canvas, bottom-corner radius ${(33 * STORE / 54 * 100).toFixed(0)}% of half-width`);

// 3. social preview 1280x640: symbol 460 px high (72% of the height), centred; no text
const sc = 460 / (y1 - y0 + 1);
const social = render(1280, 640, sc, 640, 320 + (CY - (y0 + y1 + 1) / 2) * sc, bg);
put("assets/bitjang-social.png", social, false);
// 4. README hero: the whole art square at 640 px (flat background)
put("assets/bitjang-hero.png", render(640, 640, 640 / W0, 320 + (CX - W0 / 2) * 640 / W0, 320 + (CY - H0 / 2) * 640 / W0, bg), false);

fs.writeFileSync(path.join(ROOT, "android/icon/background-color.txt"), hex + "\n");
console.log("background colour", hex);
