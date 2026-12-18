// Builds every icon asset from the master drawing android/icon/icon.svg.
//   node scripts/icons/build-assets.cjs [--play <dir>]
// Writes (relative to the repository root):
//   android/res/drawable-nodpi/ic_launcher_foreground.png   432x432 RGBA, adaptive foreground
//   android/res/drawable/ic_launcher_background.xml         the master's background colour
//   android/res/drawable/ic_launcher_monochrome.xml  and
//   android/icon/monochrome.svg                             themed-icon layer (monochrome.cjs)
//   android/icon/store-icon-512.png                         512x512 RGBA (opaque), Play listing
//   assets/bitjang-social.png                               1280x640 RGB
//   assets/bitjang-hero.png                                 640x640 RGB
// With --play <dir> also <dir>/icon-512.png and <dir>/feature-graphic-1024x500.png.
// Needs node and rsvg-convert. Every PNG is re-encoded with only IHDR, sRGB, IDAT and IEND.
const fs = require("fs"), os = require("os"), path = require("path");
const { execFileSync } = require("child_process");
const { decode, encode } = require("./png.cjs");
const { monochrome } = require("./monochrome.cjs");

const ROOT = path.resolve(__dirname, "../..");
const args = process.argv.slice(2);
const playDir = args[0] === "--play" && args[1] ? path.resolve(args[1]) : null;
if (args.length && !playDir) { console.error("usage: node build-assets.cjs [--play <dir>]"); process.exit(2); }

const master = fs.readFileSync(path.join(ROOT, "android/icon/icon.svg"), "utf8");
const BG_GROUP = /<g id="background">.*?<\/g>/s;
const BG = master.match(/<g id="background"><rect [^>]*fill="(#[0-9a-fA-F]{6})"/)[1].toUpperCase();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bitjang-icons-"));

// The master seen through another window (in master units), rendered at w x h.
function render([x, y, vw, vh], w, h, withBackground) {
	const svg = master
		.replace(/width="512" height="512" viewBox="0 0 512 512"/, `width="${w}" height="${h}" viewBox="${x} ${y} ${vw} ${vh}"`)
		.replace(BG_GROUP, withBackground ? `<rect x="${x - 1}" y="${y - 1}" width="${vw + 2}" height="${vh + 2}" fill="${BG}"/>` : "");
	const file = path.join(tmp, "in.svg"), out = path.join(tmp, "out.png");
	fs.writeFileSync(file, svg);
	execFileSync("rsvg-convert", ["-w", String(w), "-h", String(h), "-o", out, file]);
	return decode(out);
}
function put(file, img, alpha) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	encode(img, file, alpha);
	console.log("wrote", path.relative(ROOT, file), fs.statSync(file).size, "bytes");
}
const inRoot = rel => path.join(ROOT, rel);

// Measure the symbol (the master without its background), in master units.
const S = 4, probe = render([0, 0, 512, 512], 512 * S, 512 * S, false);
const pts = [];
for (let y = 0; y < probe.h; y++) for (let x = 0; x < probe.w; x++) if (probe.data[(y * probe.w + x) * 4 + 3] > 20) pts.push([(x + 0.5) / S, (y + 0.5) / S]);
const box = pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [512, 512, 0, 0]);

// Adaptive icon: 108 dp canvas, everything inside the circle of 66 dp diameter (radius 33).
// Centre the canvas where that circle can be smallest, leaving RADIUS_DP to the farthest pixel.
const RADIUS_DP = 32.4;
const maxR = cy => pts.reduce((m, [x, y]) => Math.max(m, Math.hypot(x - 256, y - cy)), 0);
let cy = 256, r = maxR(cy);
for (let y = 220; y <= 290; y += 0.5) { const v = maxR(y); if (v < r) { r = v; cy = y; } }
const K = RADIUS_DP / r; // dp per master unit

const side = 108 / K;
const fg = render([256 - side / 2, cy - side / 2, side, side], 432, 432, false);
put(inRoot("android/res/drawable-nodpi/ic_launcher_foreground.png"), fg, true);
let far = 0;
for (let y = 0; y < 432; y++) for (let x = 0; x < 432; x++) if (fg.data[(y * 432 + x) * 4 + 3] > 20) far = Math.max(far, Math.hypot(x + 0.5 - 216, y + 0.5 - 216) / 4);
if (far > 33) throw new Error(`foreground leaves the safe circle: ${far.toFixed(2)} dp`);
console.log(`foreground: farthest pixel ${far.toFixed(2)} dp from the centre (limit 33, margin ${(33 - far).toFixed(2)}); symbol ${((box[2] - box[0]) * K).toFixed(1)} x ${((box[3] - box[1]) * K).toFixed(1)} dp`);

fs.writeFileSync(inRoot("android/res/drawable/ic_launcher_background.xml"), `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="${BG}" android:pathData="M0,0h108v108h-108z" />
</vector>
`);
// Master units before the master's own placement of the drawing -> dp on the 108 canvas.
const place = master.match(/id="art" transform="translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\) translate\(-([\d.]+) -([\d.]+)\)"/).slice(1).map(Number);
const [tx, ty, scale, ox, oy] = place;
monochrome(ROOT, (x, y) => [54 + (tx + scale * (x - ox) - 256) * K, 54 + (ty + scale * (y - oy) - cy) * K]);

// Play icon and README hero: the master as drawn (Play only rounds the corners).
const store = render([0, 0, 512, 512], 512, 512, true);
put(inRoot("android/icon/store-icon-512.png"), store, true);
put(inRoot("assets/bitjang-hero.png"), render([0, 0, 512, 512], 640, 640, true), false);
// Wide pictures: the symbol centred, `height` px tall, no text.
function wide(w, h, height) {
	const u = (box[3] - box[1]) / height; // master units per px
	return render([(box[0] + box[2]) / 2 - w * u / 2, (box[1] + box[3]) / 2 - h * u / 2, w * u, h * u], w, h, true);
}
put(inRoot("assets/bitjang-social.png"), wide(1280, 640, 460), false);
if (playDir) {
	put(path.join(playDir, "icon-512.png"), store, true);
	put(path.join(playDir, "feature-graphic-1024x500.png"), wide(1024, 500, 360), false);
}
fs.rmSync(tmp, { recursive: true, force: true });
