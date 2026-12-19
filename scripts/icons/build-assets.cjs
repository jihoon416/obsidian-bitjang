// Builds every icon asset from the master drawing android/icon/icon.svg.
//   node scripts/icons/build-assets.cjs [--play <dir>]
// Writes (relative to the repository root):
//   android/res/drawable-nodpi/ic_launcher_foreground.png   432x432 RGBA, adaptive foreground
//   android/res/drawable/ic_launcher_background.xml         the master's background gradient
//   android/icon/monochrome.svg                             themed-icon layer (monochrome.cjs)
//   android/res/drawable-nodpi/ic_launcher_monochrome.png   the same, 432x432 RGBA
//   android/icon/store-icon-512.png                         512x512 RGBA (opaque), Play listing
//   assets/bitjang-social.png                               1280x640 RGBA, no background
//   assets/bitjang-hero.png                                 640 px wide RGBA, no background, cropped to the symbol
// Only the pictures a platform needs a background for keep it: the launcher background layer,
// the Play icon and the feature graphic.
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
const GRAD = master.match(/<linearGradient id="x3bg"[^>]*y1="([\d.]+)"[^>]*y2="([\d.]+)">\s*<stop offset="0" stop-color="(#[0-9a-fA-F]{6})"\/>\s*<stop offset="1" stop-color="(#[0-9a-fA-F]{6})"\/>/);
if (!GRAD) throw new Error("icon.svg: background gradient x3bg not found");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bitjang-icons-"));

// The master seen through another window (in master units), rendered at w x h.
function render([x, y, vw, vh], w, h, withBackground, source = master) {
	const svg = source
		.replace(/width="512" height="512" viewBox="0 0 512 512"/, `width="${w}" height="${h}" viewBox="${x} ${y} ${vw} ${vh}"`)
		.replace(BG_GROUP, withBackground ? `<rect x="${x - 1}" y="${y - 1}" width="${vw + 2}" height="${vh + 2}" fill="url(#x3bg)"/>` : "");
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

// Adaptive icon: the 512 master is the 108 dp canvas, drawn as is. Everything has to stay inside
// the circle of 66 dp diameter (radius 33).
function layer(file, source) {
	const img = render([0, 0, 512, 512], 432, 432, false, source);
	let far = 0;
	for (let y = 0; y < 432; y++) for (let x = 0; x < 432; x++) if (img.data[(y * 432 + x) * 4 + 3] > 20) far = Math.max(far, Math.hypot(x + 0.5 - 216, y + 0.5 - 216) / 4);
	if (far > 33) throw new Error(`${file} leaves the safe circle: ${far.toFixed(2)} dp`);
	console.log(`farthest pixel ${far.toFixed(2)} dp from the centre (limit 33)`);
	put(inRoot(file), img, true);
}
layer("android/res/drawable-nodpi/ic_launcher_foreground.png", master);
const mono = monochrome(master);
fs.writeFileSync(inRoot("android/icon/monochrome.svg"), mono);
layer("android/res/drawable-nodpi/ic_launcher_monochrome.png", mono);

const dp = v => Math.round(v * 108 / 512 * 100) / 100;
fs.writeFileSync(inRoot("android/res/drawable/ic_launcher_background.xml"), `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="108" android:viewportHeight="108">
    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient android:type="linear"
                android:startX="54" android:startY="${dp(GRAD[1])}"
                android:endX="54" android:endY="${dp(GRAD[2])}"
                android:startColor="${GRAD[3].toUpperCase()}" android:endColor="${GRAD[4].toUpperCase()}" />
        </aapt:attr>
    </path>
</vector>
`);

// Play icon: the master as drawn (Play only rounds the corners).
const store = render([0, 0, 512, 512], 512, 512, true);
put(inRoot("android/icon/store-icon-512.png"), store, true);
// README hero: no background (the gaps show the page), cropped to the symbol with a thin margin.
const M = 4; // master units
const heroBox = [box[0] - M, box[1] - M, box[2] - box[0] + 2 * M, box[3] - box[1] + 2 * M];
put(inRoot("assets/bitjang-hero.png"), render(heroBox, 640, Math.round(640 * heroBox[3] / heroBox[2]), false), true);
// Wide pictures: the symbol centred, `height` px tall, no text.
function wide(w, h, height, withBackground) {
	const u = (box[3] - box[1]) / height; // master units per px
	return render([(box[0] + box[2]) / 2 - w * u / 2, (box[1] + box[3]) / 2 - h * u / 2, w * u, h * u], w, h, withBackground);
}
put(inRoot("assets/bitjang-social.png"), wide(1280, 640, 460, false), true);
if (playDir) {
	put(path.join(playDir, "icon-512.png"), store, true);
	put(path.join(playDir, "feature-graphic-1024x500.png"), wide(1024, 500, 360, true), false);
}
fs.rmSync(tmp, { recursive: true, force: true });
