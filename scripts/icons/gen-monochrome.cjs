// Draws the themed-icon (monochrome) layer as plain shapes and writes the SAME path to
//   android/icon/monochrome.svg  and  android/res/drawable/ic_launcher_monochrome.xml
// (android/icon/make-icons.sh checks that the two stay identical). Units: dp on the 108 canvas.
// Not a trace of the illustration: same composition (arched double door, bar across,
// two ring pulls) with bolder parts and wider gaps so it reads at 48 dp when tinted.
const fs = require("fs"), path = require("path");
const P = {
  cx: 54,
  doorL: 30, doorR: 78, doorTop: 23, doorBot: 77, doorCorner: 2, archY: 41,   // door
  seam: 3.0,                    // gap between the two leaves (art: 2 dp)
  barL: 24.5, barR: 83.5, barT: 50.8, barB: 57.2, barEnd: 1.8,                // bar
  gapBar: 2.4,                  // clear gap between bar and door
  ringDx: 12.5, ringY: 54, R: 6.6, r: 3.9,                                    // ring pulls
  gapRing: 2.0,                 // clear gap around a ring (door and bar are cut by this)
};
const f = v => String(Math.round(v * 100) / 100);
const rx = (P.doorR - P.doorL) / 2, ry = P.archY - P.doorTop;                 // arch ellipse
const sx = P.seam / 2, Rc = P.R + P.gapRing;
const yU = P.barT - P.gapBar, yL = P.barB + P.gapBar;                         // door edges at the bar
const ellY = dx => P.archY - ry * Math.sqrt(1 - (dx / rx) ** 2);              // arch height at x = cx+dx
const notch = y => Math.sqrt(Rc ** 2 - (y - P.ringY) ** 2);                   // half chord of the cut circle
const segs = [];
// door leaves: left leaf, mirrored for the right leaf (m = -1 mirrors x about cx; sweep flips)
function leaves(m) {
  const X = x => P.cx + m * (x - P.cx), S = s => (m === 1 ? s : 1 - s);
  const rcx = P.cx - P.ringDx;                                                // ring centre of the LEFT leaf
  const dU = notch(yU), dL = notch(yL);
  const tx = P.cx - sx;                                                       // leaf edge at the seam
  const yt = ellY(-sx);
  // upper leaf (clockwise on the left leaf): left side up, arch, seam edge down, bar edge back with a bite around the ring
  segs.push(`M${f(X(P.doorL))} ${f(yU)} V${f(P.archY)} A${f(rx)} ${f(ry)} 0 0 ${S(1)} ${f(X(tx))} ${f(yt)} V${f(yU)} H${f(X(rcx + dU))} A${f(Rc)} ${f(Rc)} 0 0 ${S(0)} ${f(X(rcx - dU))} ${f(yU)} H${f(X(P.doorL))} Z`);
  // lower leaf: bar edge with a bite, seam edge down, bottom, left side up
  const c = P.doorCorner;
  segs.push(`M${f(X(P.doorL))} ${f(yL)} H${f(X(rcx - dL))} A${f(Rc)} ${f(Rc)} 0 0 ${S(0)} ${f(X(rcx + dL))} ${f(yL)} H${f(X(tx))} V${f(P.doorBot)} H${f(X(P.doorL + c))} A${c} ${c} 0 0 ${S(1)} ${f(X(P.doorL))} ${f(P.doorBot - c)} Z`);
}
leaves(1); leaves(-1);
// bar: three pieces (left end, middle, right end) with concave ends where the ring cuts it
const bw = Math.sqrt(Rc ** 2 - (P.barT - P.ringY) ** 2), e = P.barEnd, c1 = P.cx - P.ringDx, c2 = P.cx + P.ringDx;
segs.push(`M${f(P.barL + e)} ${f(P.barT)} H${f(c1 - bw)} A${f(Rc)} ${f(Rc)} 0 0 0 ${f(c1 - bw)} ${f(P.barB)} H${f(P.barL + e)} A${e} ${e} 0 0 1 ${f(P.barL)} ${f(P.barB - e)} V${f(P.barT + e)} A${e} ${e} 0 0 1 ${f(P.barL + e)} ${f(P.barT)} Z`);
segs.push(`M${f(c1 + bw)} ${f(P.barT)} H${f(c2 - bw)} A${f(Rc)} ${f(Rc)} 0 0 0 ${f(c2 - bw)} ${f(P.barB)} H${f(c1 + bw)} A${f(Rc)} ${f(Rc)} 0 0 0 ${f(c1 + bw)} ${f(P.barT)} Z`);
segs.push(`M${f(c2 + bw)} ${f(P.barT)} H${f(P.barR - e)} A${e} ${e} 0 0 1 ${f(P.barR)} ${f(P.barT + e)} V${f(P.barB - e)} A${e} ${e} 0 0 1 ${f(P.barR - e)} ${f(P.barB)} H${f(c2 + bw)} A${f(Rc)} ${f(Rc)} 0 0 1 ${f(c2 + bw)} ${f(P.barT)} Z`);
// rings: hollow (even-odd) circles
for (const c of [c1, c2]) {
  segs.push(`M${f(c - P.R)} ${f(P.ringY)} A${P.R} ${P.R} 0 1 0 ${f(c + P.R)} ${f(P.ringY)} A${P.R} ${P.R} 0 1 0 ${f(c - P.R)} ${f(P.ringY)} Z`);
  segs.push(`M${f(c - P.r)} ${f(P.ringY)} A${P.r} ${P.r} 0 1 0 ${f(c + P.r)} ${f(P.ringY)} A${P.r} ${P.r} 0 1 0 ${f(c - P.r)} ${f(P.ringY)} Z`);
}
const d = segs.join(" ");
const here = path.resolve(__dirname, "../../android/icon");
fs.writeFileSync(path.join(here, "monochrome.svg"),
`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108" width="108" height="108">
  <!-- Themed-icon (monochrome) layer, drawn as shapes (see scripts/icons/gen-monochrome.cjs). Keep the pathData
       in res/drawable/ic_launcher_monochrome.xml identical (icon/make-icons.sh checks it).
       Everything stays inside the 66 dp circle around the centre. -->
  <path id="monochrome" fill="#000000" fill-rule="evenodd" d="${d}"/>
</svg>
`);
fs.writeFileSync(path.join(here, "../res/drawable/ic_launcher_monochrome.xml"),
`<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#000000" android:fillType="evenOdd" android:pathData="${d}" />
</vector>
`);
// safe-zone check on the drawn shapes (sample the path's key points)
console.log("pieces:", segs.length, "path length:", d.length);
console.log("max radius of door corners:", Math.hypot(P.doorR - P.cx, P.doorBot - 54).toFixed(2), "arch top:", 54 - P.doorTop, "bar end:", P.barR - 54);
