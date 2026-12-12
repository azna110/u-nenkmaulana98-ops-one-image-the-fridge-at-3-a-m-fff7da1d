// One Image: The Fridge at 3 A.M.
// A program that draws, pixel by pixel from code alone, the inside of a
// fridge at 3 a.m. where the food is living its secret night life.
// No image is loaded, no network is used: every pixel is computed here.
// Deterministic: same bytes on every run.
//
// The joke, readable at thumbnail size: on the middle shelf the leftovers
// are holding a secret meeting around a tiny table, the milk carton stands
// guard with a flashlight, the pickles are playing poker, and the cake
// slice is pretending it was never touched (sunglasses, fake moustache,
// hiding behind the butter dish). The fridge bulb glows warm against the
// cold blue dark of 3 a.m.

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const W = 800;
const H = 800;

// ---------------------------------------------------------------------------
// Deterministic PRNG (mulberry32) — only for speckles/frost, never for layout.
// ---------------------------------------------------------------------------
let seed = 0x3a4d21;
function rnd(): number {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------
// Framebuffer
// ---------------------------------------------------------------------------
const px = new Uint8Array(W * H * 3);
function setPx(x: number, y: number, r: number, g: number, b: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = r; px[i + 1] = g; px[i + 2] = b;
}
function blendPx(x: number, y: number, r: number, g: number, b: number, a: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  if (a >= 1) { setPx(x, y, r, g, b); return; }
  const i = (y * W + x) * 3;
  px[i] = Math.round(px[i] * (1 - a) + r * a);
  px[i + 1] = Math.round(px[i + 1] * (1 - a) + g * a);
  px[i + 2] = Math.round(px[i + 2] * (1 - a) + b * a);
}
type C = [number, number, number];

function fillRect(x0: number, y0: number, x1: number, y1: number, c: C): void {
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.ceil(y1)); y++)
    for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(W - 1, Math.ceil(x1)); x++)
      setPx(x, y, c[0], c[1], c[2]);
}
function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: C): void {
  if (rx <= 0 || ry <= 0) return; // degenerate ellipse: nothing to draw
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPx(x, y, c[0], c[1], c[2]);
    }
}
function fillCircle(cx: number, cy: number, r: number, c: C): void {
  fillEllipse(cx, cy, r, r, c);
}
function ring(cx: number, cy: number, r0: number, r1: number, c: C): void {
  for (let y = Math.floor(cy - r1); y <= Math.ceil(cy + r1); y++)
    for (let x = Math.floor(cx - r1); x <= Math.ceil(cx + r1); x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d >= r0 && d <= r1) setPx(x, y, c[0], c[1], c[2]);
    }
}
function discBlend(cx: number, cy: number, r: number, c: C, a0: number): void {
  // Soft radial glow: alpha falls off linearly to the edge.
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < r) blendPx(x, y, c[0], c[1], c[2], a0 * (1 - d / r));
    }
}
function poly(points: [number, number][], c: C): void {
  // Filled polygon, scanline fill.
  let minY = Infinity, maxY = -Infinity;
  for (const p of points) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    }
    xs.sort((m, n) => m - n);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) setPx(x, y, c[0], c[1], c[2]);
  }
}
function thickLine(x0: number, y0: number, x1: number, y1: number, w: number, c: C): void {
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
  const h = w / 2;
  poly([[x0 + nx * h, y0 + ny * h], [x1 + nx * h, y1 + ny * h],
        [x1 - nx * h, y1 - ny * h], [x0 - nx * h, y0 - ny * h]], c);
}
function rrect(x0: number, y0: number, x1: number, y1: number, r: number, c: C): void {
  fillRect(x0 + r, y0, x1 - r, y1, c);
  fillRect(x0, y0 + r, x1, y1 - r, c);
  fillCircle(x0 + r, y0 + r, r, c); fillCircle(x1 - r, y0 + r, r, c);
  fillCircle(x0 + r, y1 - r, r, c); fillCircle(x1 - r, y1 - r, r, c);
}
function outlineRect(x0: number, y0: number, x1: number, y1: number, t: number, c: C): void {
  fillRect(x0, y0, x1, y0 + t, c); fillRect(x0, y1 - t, x1, y1, c);
  fillRect(x0, y0, x0 + t, y1, c); fillRect(x1 - t, y0, x1, y1, c);
}

// Eyes: two white dots with dark pupils, looking in direction (dx, dy).
function eyes(cx: number, cy: number, gap: number, r: number, dx: number, dy: number): void {
  for (const s of [-1, 1]) {
    fillCircle(cx + s * gap, cy, r, [255, 255, 255]);
    fillCircle(cx + s * gap + dx, cy + dy, Math.max(1, r * 0.5), [20, 20, 28]);
  }
}
function smile(cx: number, cy: number, w: number, c: C): void {
  thickLine(cx - w, cy, cx - w * 0.3, cy + w * 0.45, 3, c);
  thickLine(cx + w * 0.3, cy + w * 0.45, cx + w, cy, 3, c);
}
function worriedMouth(cx: number, cy: number, w: number, c: C): void {
  thickLine(cx - w, cy + w * 0.4, cx, cy, 3, c);
  thickLine(cx, cy, cx + w, cy + w * 0.4, 3, c);
}

// ---------------------------------------------------------------------------
// PNG encoder (filter 0, zlib level 9, CRC32) — deterministic.
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  dv.setUint32(8 + data.length, crc);
  return out;
}
function encodePNG(): Uint8Array {
  const raw = new Uint8Array(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const comp = deflateSync(raw, { level: 9 });
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W); dv.setUint32(4, H);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", comp), chunk("IEND", new Uint8Array(0))];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

// ---------------------------------------------------------------------------
// Scene: fridge interior, 3 a.m.
// ---------------------------------------------------------------------------
const DARK: C = [10, 16, 34];       // night outside the fridge
const WALL_TOP: C = [148, 178, 205];
const WALL_BOT: C = [74, 102, 138];
const SHELF: C = [196, 212, 226];
const SHELF_EDGE: C = [140, 160, 182];
const INK: C = [24, 28, 40];

function background(): void {
  // Night outside the fridge door frame.
  fillRect(0, 0, W, H, DARK);
  // Fridge interior: cool blue-grey gradient, colder toward the bottom.
  for (let y = 0; y < H; y++) {
    const t = y / H;
    const r = Math.round(WALL_TOP[0] * (1 - t) + WALL_BOT[0] * t);
    const g = Math.round(WALL_TOP[1] * (1 - t) + WALL_BOT[1] * t);
    const b = Math.round(WALL_TOP[2] * (1 - t) + WALL_BOT[2] * t);
    for (let x = 34; x < W - 34; x++) setPx(x, y, r, g, b);
  }
  // Dark vignette: the world outside is asleep, only the fridge is awake.
  for (let y = 0; y < H; y++)
    for (let x = 34; x < W - 34; x++) {
      const dx = Math.max(0, Math.abs(x - W / 2) - 300) / 100;
      const dy = Math.max(0, Math.abs(y - H / 2) - 300) / 100;
      const d = Math.min(1, dx + dy);
      if (d > 0.4) blendPx(x, y, 8, 14, 30, (d - 0.4) * 0.55);
    }
  // Fridge door frame.
  outlineRect(28, 0, W - 28, H, 10, [38, 48, 70]);
  fillRect(28, 0, 40, H, [52, 64, 90]);
  fillRect(W - 40, 0, W - 28, H, [52, 64, 90]);
}

function bulb(): void {
  // Warm fridge bulb, top centre, glowing against the cold dark.
  discBlend(400, 52, 260, [255, 214, 130], 0.5);
  discBlend(400, 52, 130, [255, 226, 160], 0.55);
  fillRect(368, 18, 432, 34, [70, 76, 88]);
  fillEllipse(400, 52, 34, 22, [255, 240, 190]);
  fillEllipse(400, 50, 22, 13, [255, 252, 225]);
  // Light cone spilling down onto the meeting below: blended only, so the
  // wall and the butter dish stay visible through the light.
  for (let y = 70; y < 470; y++) {
    const half = 28 + ((y - 70) / 400) * 92;
    for (let x = Math.floor(400 - half); x <= Math.ceil(400 + half); x++) {
      blendPx(x, y, 255, 228, 150, 0.30);
    }
  }
}

function clock3am(): void {
  // Little round clock on the back wall: hands at 3:00.
  fillCircle(668, 96, 34, [245, 245, 238]);
  ring(668, 96, 30, 34, INK);
  thickLine(668, 96, 668, 74, 4, INK);   // up to 12
  thickLine(668, 96, 690, 96, 4, INK);   // right to 3
  fillCircle(668, 96, 4, INK);
}

function shelf(y: number): void {
  fillRect(40, y, W - 40, y + 14, SHELF);
  fillRect(40, y + 14, W - 40, y + 18, SHELF_EDGE);
  // Cold shadow under the shelf.
  for (let yy = y + 18; yy < y + 30; yy++)
    for (let x = 40; x < W - 40; x++) blendPx(x, yy, 20, 32, 56, 0.25 * (1 - (yy - y - 18) / 12));
}

// --- Top shelf: the milk carton stands guard with a flashlight. ---------
function milkGuard(): void {
  const x = 150, y = 96; // top-left of carton body
  // Flashlight beam sweeping right, toward the meeting.
  poly([[x + 78, y + 118], [x + 78, y + 138], [x + 300, y + 210], [x + 300, y + 150]], [255, 244, 190]);
  for (let yy = y + 110; yy < y + 220; yy++)
    for (let xx = x + 70; xx < x + 310; xx++) blendPx(xx, yy, 255, 244, 190, 0.10);
  // Carton body.
  rrect(x, y + 40, x + 84, y + 200, 8, [246, 248, 250]);
  poly([[x, y + 40], [x + 84, y + 40], [x + 68, y], [x + 16, y]], [232, 236, 240]);
  fillRect(x + 28, y - 8, x + 56, y + 4, [52, 110, 200]); // blue cap
  // Blue label band.
  fillRect(x, y + 96, x + 84, y + 132, [52, 110, 200]);
  fillCircle(x + 42, y + 114, 12, [255, 255, 255]);
  fillCircle(x + 42, y + 114, 7, [52, 110, 200]);
  // Stern guard face, eyes on the door.
  eyes(x + 42, y + 70, 14, 7, 4, 0);
  thickLine(x + 28, y + 88, x + 56, y + 88, 4, INK); // flat serious mouth
  // Little helmet: a bottle cap.
  fillEllipse(x + 42, y + 8, 30, 10, [180, 60, 60]);
  // Flashlight in its hand.
  fillRect(x + 72, y + 118, x + 96, y + 136, [60, 64, 74]);
  fillCircle(x + 98, y + 127, 9, [255, 246, 200]);
  // Feet.
  fillEllipse(x + 22, y + 202, 14, 6, INK);
  fillEllipse(x + 62, y + 202, 14, 6, INK);
}

function eggCarton(): void {
  // Sleepy eggs, one peeking out, on the top shelf right.
  const x = 560, y = 218;
  rrect(x, y + 46, x + 150, y + 76, 8, [214, 196, 170]);
  for (let i = 0; i < 3; i++) {
    const ex = x + 26 + i * 48;
    fillEllipse(ex, y + 40, 20, 26, [250, 244, 232]);
    if (i === 1) { // the middle egg is awake and watching the meeting
      eyes(ex, y + 34, 7, 4, -3, 2);
      fillCircle(ex - 5, y + 48, 2, INK); fillCircle(ex + 5, y + 48, 2, INK);
    } else { // the others are asleep: closed eyes
      thickLine(ex - 10, y + 32, ex - 2, y + 36, 3, INK);
      thickLine(ex + 2, y + 36, ex + 10, y + 32, 3, INK);
    }
  }
  fillRect(x + 8, y + 76, x + 142, y + 82, [190, 172, 146]);
}

function butterDish(): void {
  const x = 300, y = 254;
  fillEllipse(x + 40, y + 46, 46, 12, [210, 220, 232]);
  rrect(x, y + 14, x + 80, y + 46, 6, [250, 214, 90]);
  fillRect(x, y + 8, x + 80, y + 18, [240, 240, 244]);
}

// --- Middle shelf: the leftovers' secret meeting. ------------------------
function meetingTable(): void {
  // Tiny round table, centre stage.
  fillEllipse(400, 452, 120, 26, [150, 100, 60]);
  fillEllipse(400, 448, 120, 24, [176, 122, 72]);
  fillRect(394, 470, 406, 540, [120, 80, 46]);
  fillEllipse(400, 542, 40, 10, [120, 80, 46]);
  // Candle: the meeting is lit by a birthday candle.
  fillRect(396, 420, 404, 448, [250, 250, 244]);
  fillEllipse(400, 414, 7, 11, [255, 200, 60]);
  discBlend(400, 412, 46, [255, 190, 80], 0.45);
}

function leftover(cx: number, baseY: number, body: C, lid: C, tilt: number, mood: "talk" | "listen" | "shock"): void {
  // A leftover container with a face, sitting at the meeting.
  const w = 46, h = 52;
  const x0 = cx - w, y0 = baseY - h;
  // Lid, ajar, tilted like a raised eyebrow.
  poly([[x0 - 6, y0 + 8 + tilt], [x0 + w * 2 + 6, y0 + 8 - tilt], [x0 + w * 2, y0 - 2 - tilt], [x0, y0 - 2 + tilt]], lid);
  rrect(x0, y0 + 8, x0 + w * 2, y0 + h, 8, body);
  fillRect(x0 + 6, y0 + 26, x0 + w * 2 - 6, y0 + 32, [255, 255, 255]);
  eyes(cx, y0 + 44, 13, 6, mood === "talk" ? 3 : -2, mood === "shock" ? -2 : 0);
  if (mood === "talk") {
    // Open mouth, mid-sentence, plus a speech hand.
    fillEllipse(cx, y0 + 62, 7, 9, [90, 30, 30]);
    thickLine(cx + w, y0 + 20, cx + w + 22, y0 - 6, 5, body);
  } else if (mood === "shock") {
    fillCircle(cx, y0 + 62, 6, [90, 30, 30]);
  } else {
    smile(cx, y0 + 62, 9, INK);
  }
}

function picklePoker(): void {
  // The pickles' poker game, right of the table: a jar, cards, chips.
  const x = 570, y = 430;
  // Green pickle jar with two pickles inside, one dealing.
  rrect(x, y, x + 110, y + 110, 14, [190, 220, 190]);
  fillEllipse(x + 55, y + 8, 52, 10, [140, 180, 140]);
  // Pickle 1: tall, sunglasses, holding cards.
  fillEllipse(x + 34, y + 58, 13, 34, [74, 150, 74]);
  fillRect(x + 20, y + 46, x + 48, y + 52, INK); // shades
  // Pickle 2: short, leaning in.
  fillEllipse(x + 78, y + 72, 12, 24, [96, 170, 88]);
  eyes(x + 78, y + 62, 6, 3, -3, 1);
  // Cards fanned on the shelf.
  poly([[x - 58, y + 96], [x - 18, y + 88], [x - 8, y + 116], [x - 48, y + 124]], [250, 250, 244]);
  poly([[x - 40, y + 100], [x + 2, y + 96], [x + 12, y + 122], [x - 30, y + 126]], [250, 250, 244]);
  fillCircle(x - 30, y + 106, 5, [200, 60, 60]);
  fillCircle(x - 12, y + 110, 5, [40, 40, 40]);
  // Poker chips.
  fillEllipse(x - 70, y + 128, 12, 5, [200, 60, 60]);
  fillEllipse(x - 70, y + 122, 12, 5, [230, 230, 230]);
  fillEllipse(x - 44, y + 130, 12, 5, [52, 110, 200]);
}

// --- Bottom shelf: the cake pretending it was never touched. -------------
function cakeHiding(): void {
  // A slice of cake behind the butter dish, wearing sunglasses and a fake
  // moustache, trying very hard to look like a whole untouched cake.
  const x = 250, y = 600;
  // Plate.
  fillEllipse(x + 70, y + 108, 84, 14, [240, 242, 246]);
  // Cake slice: pink frosting, cream layers.
  poly([[x, y + 100], [x + 140, y + 100], [x + 140, y + 40], [x, y + 40]], [250, 214, 200]);
  poly([[x, y + 78], [x + 140, y + 78], [x + 140, y + 62], [x, y + 62]], [255, 245, 230]);
  poly([[x, y + 40], [x + 140, y + 40], [x + 140, y + 22], [x, y + 22]], [244, 130, 160]);
  // Cherry on top.
  fillCircle(x + 70, y + 12, 12, [200, 30, 50]);
  thickLine(x + 70, y + 2, x + 78, y - 8, 3, [40, 120, 60]);
  // Sunglasses + fake moustache = "never touched".
  fillRect(x + 34, y + 48, x + 66, y + 60, INK);
  fillRect(x + 74, y + 48, x + 106, y + 60, INK);
  thickLine(x + 66, y + 54, x + 74, y + 54, 3, INK);
  fillEllipse(x + 70, y + 74, 22, 6, [60, 40, 20]); // moustache
  // One guilty crumb trail leading away from the slice.
  fillCircle(x + 150, y + 112, 3, [200, 150, 110]);
  fillCircle(x + 168, y + 116, 2, [200, 150, 110]);
  fillCircle(x + 186, y + 110, 3, [200, 150, 110]);
}

function bottomShelfProps(): void {
  // Carrot bunch dozing in the crisper drawer, far left.
  const x = 90, y = 648;
  for (let i = 0; i < 3; i++) {
    poly([[x + i * 26, y], [x + 14 + i * 26, y], [x + 7 + i * 26, y + 74]], [240, 120, 40]);
    thickLine(x + 7 + i * 26, y - 4, x + 2 + i * 26, y - 26, 4, [60, 160, 70]);
    thickLine(x + 7 + i * 26, y - 4, x + 14 + i * 26, y - 26, 4, [60, 160, 70]);
  }
  // Jam jar yawning, far right.
  const x2 = 620, y2 = 626;
  rrect(x2, y2, x2 + 78, y2 + 96, 10, [190, 60, 70]);
  fillRect(x2, y2, x2 + 78, y2 + 14, [220, 200, 80]);
  fillCircle(x2 + 39, y2 + 48, 8, [120, 20, 30]); // yawn
  eyes(x2 + 39, y2 + 32, 11, 4, 0, 1);
  // Bottle of sauce leaning in to listen.
  const x3 = 520, y3 = 616;
  rrect(x3, y3 + 30, x3 + 40, y3 + 106, 8, [210, 90, 40]);
  poly([[x3 + 8, y3 + 30], [x3 + 32, y3 + 30], [x3 + 26, y3], [x3 + 14, y3]], [210, 90, 40]);
  fillRect(x3 + 12, y3 - 6, x3 + 28, y3 + 2, INK);
  eyes(x3 + 20, y3 + 58, 8, 4, -3, 0);
  smile(x3 + 20, y3 + 74, 6, INK);
}

function frostAndCondensation(): void {
  // Frost sparkles near the top, condensation dots on the walls.
  for (let i = 0; i < 260; i++) {
    const x = 44 + rnd() * (W - 88);
    const y = 30 + rnd() * 200;
    const a = 0.25 + rnd() * 0.5;
    blendPx(Math.floor(x), Math.floor(y), 255, 255, 255, a * 0.5);
  }
  for (let i = 0; i < 60; i++) {
    const x = 44 + rnd() * (W - 88);
    const y = 240 + rnd() * 480;
    fillCircle(Math.floor(x), Math.floor(y), 1, [200, 220, 240]);
  }
}

// ---------------------------------------------------------------------------
// Compose and write the image.
// ---------------------------------------------------------------------------
function main(): void {
  background();
  bulb();
  clock3am();

  // Top shelf (y=300): the guard on duty, the sleepy eggs, the butter.
  shelf(300);
  milkGuard();
  eggCarton();
  butterDish();

  // Middle shelf (y=540): the secret meeting + the poker game.
  shelf(540);
  meetingTable();
  leftover(280, 448, [232, 120, 90], [200, 90, 60], -4, "talk");   // chair: tomato tub, mid-sentence
  leftover(400, 448, [120, 170, 220], [90, 140, 190], 3, "listen"); // chair: blue tub, nodding
  leftover(520, 448, [150, 200, 110], [120, 170, 80], -2, "shock"); // chair: green tub, gasping
  picklePoker();

  // Bottom shelf (y=722): the cake in disguise, the dozing carrots, the jam.
  shelf(722);
  cakeHiding();
  bottomShelfProps();

  frostAndCondensation();

  const png = encodePNG();
  mkdirSync("/output", { recursive: true });
  writeFileSync("/output/entry.png", png);
  console.log(`wrote /output/entry.png ${png.length} bytes ${W}x${H}`);
}

main();
