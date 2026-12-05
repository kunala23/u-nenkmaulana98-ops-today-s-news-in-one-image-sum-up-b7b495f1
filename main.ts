// Today's News in One Image — Sunday 6 December 2026.
// A single newspaper-style front page, drawn entirely in code:
// 5x7 bitmap font, canvas primitives, hand-rolled PNG encoder.
// No network, no image files, no randomness: two runs write identical bytes.
// Writes entry.png into $MAKEFUN_OUTPUT_DIR (default /output).
import { deflateSync } from "node:zlib";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
const PAPER: RGB = [248, 243, 230];
const CARD: RGB = [255, 253, 246];
const LEAD_BG: RGB = [255, 248, 225];
const INK: RGB = [22, 21, 19];
const RED: RGB = [163, 22, 33];
const NAVY: RGB = [31, 58, 95];
const GOLD: RGB = [154, 123, 10];
const GREY: RGB = [107, 101, 90];
const WHITE: RGB = [255, 255, 255];
const SKY: RGB = [214, 232, 244];
const GREEN: RGB = [46, 125, 50];

type RGB = [number, number, number];

// ---------------------------------------------------------------- canvas
const px = new Uint8Array(W * H * 3);
function fill(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    px[i * 3] = c[0];
    px[i * 3 + 1] = c[1];
    px[i * 3 + 2] = c[2];
  }
}
function set(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}
function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let yy = y; yy < y + h; yy++)
    for (let xx = x; xx < x + w; xx++) set(xx, yy, c);
}
function hline(x: number, y: number, w: number, c: RGB, t = 1): void {
  rect(x, y, w, t, c);
}
function vline(x: number, y: number, h: number, c: RGB, t = 1): void {
  rect(x, y, t, h, c);
}
function circle(cx: number, cy: number, r: number, c: RGB): void {
  for (let yy = cy - r; yy <= cy + r; yy++)
    for (let xx = cx - r; xx <= cx + r; xx++) {
      const dx = xx - cx;
      const dy = yy - cy;
      if (dx * dx + dy * dy <= r * r) set(xx, yy, c);
    }
}
function ring(cx: number, cy: number, r: number, c: RGB): void {
  for (let a = 0; a < 360; a += 2) {
    const rad = (a * Math.PI) / 180;
    set(Math.round(cx + r * Math.cos(rad)), Math.round(cy + r * Math.sin(rad)), c);
  }
}
// Bresenham line.
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    set(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
function triangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  line(x0, y0, x1, y1, c);
  line(x1, y1, x2, y2, c);
  line(x2, y2, x0, y0, c);
  // Fill by scanline.
  const minY = Math.min(y0, y1, y2);
  const maxY = Math.max(y0, y1, y2);
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    const edges: Array<[number, number, number, number]> = [
      [x0, y0, x1, y1],
      [x1, y1, x2, y2],
      [x2, y2, x0, y0],
    ];
    for (const [ax, ay, bx, by] of edges) {
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        xs.push(Math.round(ax + ((y - ay) * (bx - ax)) / (by - ay)));
      }
    }
    if (xs.length >= 2) {
      xs.sort((a, b) => a - b);
      for (let x = xs[0]; x <= xs[xs.length - 1]; x++) set(x, y, c);
    }
  }
}

// ---------------------------------------------------------------- 5x7 font
// Each glyph: 7 rows of 5 bits, '#' = on.
const GLYPHS: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "*": ["00000", "10101", "01110", "10101", "00000", "00000", "00000"],
  "[": ["01110", "01000", "01000", "01000", "01000", "01000", "01110"],
  "]": ["01110", "00010", "00010", "00010", "00010", "00010", "01110"],
};

function charWidth(scale: number): number {
  return 6 * scale;
}
function textWidth(text: string, scale: number): number {
  return text.length * charWidth(scale) - scale;
}
function drawChar(x: number, y: number, ch: string, scale: number, c: RGB): void {
  const g = GLYPHS[ch] || GLYPHS["?"];
  for (let r = 0; r < 7; r++) {
    const row = g[r];
    for (let col = 0; col < 5; col++) {
      if (row[col] === "1") rect(x + col * scale, y + r * scale, scale, scale, c);
    }
  }
}
function drawText(x: number, y: number, text: string, scale: number, c: RGB): void {
  const t = text.toUpperCase();
  for (let i = 0; i < t.length; i++) {
    drawChar(x + i * charWidth(scale), y, t[i], scale, c);
  }
}
function drawTextCentered(cx: number, y: number, text: string, scale: number, c: RGB): void {
  drawText(cx - Math.floor(textWidth(text, scale) / 2), y, text, scale, c);
}
function lineHeight(scale: number): number {
  return 9 * scale;
}
// Greedy word wrap; returns lines that fit maxWidth.
function wrap(text: string, scale: number, maxWidth: number): string[] {
  const words = text.toUpperCase().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur === "" ? w : cur + " " + w;
    if (textWidth(next, scale) <= maxWidth || cur === "") {
      cur = next;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}
function drawWrapped(x: number, y: number, text: string, scale: number, maxWidth: number, c: RGB): number {
  const lines = wrap(text, scale, maxWidth);
  for (let i = 0; i < lines.length; i++) {
    drawText(x, y + i * lineHeight(scale), lines[i], scale, c);
  }
  return y + lines.length * lineHeight(scale);
}

// ---------------------------------------------------------------- pictograms
// Each draws a small scene inside (x, y, w, h).
function drawDrums(x: number, y: number, w: number, h: number): void {
  // Sky band.
  rect(x, y, w, h, SKY);
  // Ground.
  rect(x, y + h - 14, w, 14, [232, 220, 196]);
  // Three ballot drums, marbles dropping in.
  const drumW = Math.floor(w / 4);
  const drumH = h - 46;
  const cols = [RED, NAVY, GREEN];
  for (let i = 0; i < 3; i++) {
    const dx = x + 14 + i * (drumW + 10);
    const dy = y + 22;
    rect(dx, dy, drumW, drumH, cols[i]);
    // Rim: dark lid with a white slot, like a ballot drum mouth.
    rect(dx - 3, dy - 6, drumW + 6, 8, INK);
    rect(dx + Math.floor(drumW / 2) - 12, dy - 4, 24, 4, WHITE);
    // Marble resting in the drum mouth.
    circle(dx + Math.floor(drumW / 2), dy + 6, 5, WHITE);
    ring(dx + Math.floor(drumW / 2), dy + 6, 5, INK);
    // Drum label stripe.
    rect(dx + 4, dy + Math.floor(drumH / 2), drumW - 8, 6, WHITE);
  }
  // A hand dropping a marble: dotted fall path above the middle drum.
  const mx = x + 14 + drumW + 10 + Math.floor(drumW / 2);
  line(mx - 16, y + 2, mx, y + 8, INK);
  circle(mx, y + 4, 3, WHITE);
  ring(mx, y + 4, 3, INK);
  circle(mx, y + 12, 6, WHITE);
  ring(mx, y + 12, 6, INK);
}
function drawRaceCar(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  rect(x, y + h - 12, w, 12, [120, 120, 120]);
  // Speed lines.
  hline(x + 6, y + 10, 26, WHITE, 3);
  hline(x + 6, y + 20, 38, WHITE, 3);
  // F1 car, centred in the band.
  const carX = x + 52;
  const carW = 200;
  const cy = y + 14;
  // Rear wing.
  rect(carX, cy - 2, 8, 20, INK);
  rect(carX - 4, cy - 6, 16, 5, INK);
  // Body + cockpit + helmet.
  rect(carX + 8, cy + 8, carW - 34, 12, RED);
  rect(carX + 78, cy, 36, 10, RED);
  circle(carX + 96, cy + 2, 6, WHITE);
  ring(carX + 96, cy + 2, 6, INK);
  // Nose + front wing.
  triangle(carX + carW - 26, cy + 8, carX + carW - 4, cy + 14, carX + carW - 26, cy + 20, RED);
  rect(carX + carW - 8, cy + 16, 12, 4, INK);
  // Wheels.
  circle(carX + 42, cy + 22, 10, INK);
  circle(carX + 42, cy + 22, 4, WHITE);
  circle(carX + 152, cy + 22, 10, INK);
  circle(carX + 152, cy + 22, 4, WHITE);
}
function drawRallyCar(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [233, 220, 180]);
  // Hills.
  triangle(x, y + h - 12, x + Math.floor(w / 2), y + 26, x + w, y + h - 12, GREEN);
  rect(x, y + h - 12, w, 12, [150, 110, 70]);
  // Dust puffs behind the car.
  circle(x + 22, y + h - 24, 8, WHITE);
  circle(x + 38, y + h - 30, 6, WHITE);
  circle(x + 52, y + h - 22, 5, WHITE);
  // Rally car, centred.
  const carX = x + 62;
  const carW = 190;
  const cy = y + 14;
  rect(carX, cy + 8, carW, 14, NAVY);
  rect(carX, cy + 12, carW, 4, GOLD);
  rect(carX + 52, cy, 62, 10, NAVY);
  rect(carX + 58, cy + 2, 22, 6, WHITE);
  rect(carX + 88, cy + 2, 18, 6, WHITE);
  // Roof light bar + headlight.
  rect(carX + 70, cy - 4, 26, 4, GOLD);
  circle(carX + carW - 6, cy + 13, 3, GOLD);
  // Wheels.
  circle(carX + 36, cy + 24, 10, INK);
  circle(carX + 36, cy + 24, 4, WHITE);
  circle(carX + 154, cy + 24, 10, INK);
  circle(carX + 154, cy + 24, 4, WHITE);
}
function drawStage(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [24, 22, 40]);
  // Spotlights.
  triangle(x + 10, y, x + 30, y + h - 30, x + 50, y, [255, 214, 90]);
  triangle(x + w - 50, y, x + w - 30, y + h - 30, x + w - 10, y, [255, 214, 90]);
  // Stage floor.
  rect(x, y + h - 26, w, 26, [90, 30, 40]);
  // Speaker stacks at the sides.
  rect(x + 8, y + h - 48, 26, 22, INK);
  circle(x + 21, y + h - 40, 6, WHITE);
  circle(x + 21, y + h - 30, 4, WHITE);
  rect(x + w - 34, y + h - 48, 26, 22, INK);
  circle(x + w - 21, y + h - 40, 6, WHITE);
  circle(x + w - 21, y + h - 30, 4, WHITE);
  // Microphone stand, bigger and centred.
  vline(x + Math.floor(w / 2), y + 30, h - 56, WHITE, 4);
  circle(x + Math.floor(w / 2), y + 24, 10, WHITE);
  ring(x + Math.floor(w / 2), y + 24, 10, GOLD);
  circle(x + Math.floor(w / 2), y + 24, 4, INK);
  // Crowd hands.
  for (let i = 0; i < 5; i++) {
    const hx = x + 12 + i * Math.floor((w - 24) / 5);
    vline(hx, y + h - 44, 12, WHITE, 3);
    circle(hx + 1, y + h - 46, 3, WHITE);
  }
}
function drawStorm(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [58, 68, 88]);
  // Cloud.
  circle(x + 30, y + 22, 16, WHITE);
  circle(x + 52, y + 16, 20, WHITE);
  circle(x + 76, y + 24, 15, WHITE);
  rect(x + 18, y + 24, 72, 14, WHITE);
  // Lightning bolt, big and clearly below the cloud.
  const bx = x + Math.floor(w / 2);
  triangle(bx - 8, y + 38, bx + 8, y + 38, bx + 1, y + 56, GOLD);
  triangle(bx + 1, y + 50, bx + 12, y + 50, bx - 4, y + h - 12, GOLD);
  triangle(bx - 8, y + 38, bx + 1, y + 56, bx - 2, y + 56, GOLD);
  // Rain.
  for (let i = 0; i < 6; i++) {
    const rx = x + 10 + i * 16;
    line(rx, y + 52, rx - 5, y + 66, [180, 200, 230]);
    line(rx, y + 68, rx - 5, y + 80, [180, 200, 230]);
  }
  // Ground.
  rect(x, y + h - 10, w, 10, [40, 48, 60]);
}
function drawRocket(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [16, 24, 48]);
  // Stars.
  const stars: Array<[number, number]> = [
    [0.12, 0.15], [0.3, 0.08], [0.55, 0.2], [0.78, 0.1], [0.9, 0.28],
    [0.2, 0.4], [0.85, 0.55], [0.08, 0.62], [0.65, 0.75],
  ];
  for (const [fx, fy] of stars) {
    circle(x + Math.floor(fx * w), y + Math.floor(fy * h), 2, WHITE);
  }
  // Rocket body.
  const cx = x + Math.floor(w / 2);
  rect(cx - 10, y + 12, 20, 44, WHITE);
  triangle(cx - 10, y + 12, cx + 10, y + 12, cx, y - 2 + 12, RED);
  rect(cx - 10, y + 40, 20, 6, RED);
  // Fins.
  triangle(cx - 10, y + 44, cx - 20, y + 60, cx - 10, y + 56, RED);
  triangle(cx + 10, y + 44, cx + 20, y + 60, cx + 10, y + 56, RED);
  // Window.
  circle(cx, y + 26, 5, SKY);
  ring(cx, y + 26, 5, INK);
  // Flame.
  triangle(cx - 7, y + 56, cx + 7, y + 56, cx, y + h - 6, GOLD);
  triangle(cx - 3, y + 56, cx + 3, y + 56, cx, y + h - 14, [255, 120, 40]);
  // Ground pad.
  rect(x + 8, y + h - 6, w - 16, 6, [90, 96, 110]);
}
function drawRunner(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  // Sun.
  circle(x + w - 22, y + 16, 10, GOLD);
  // Road.
  rect(x, y + h - 16, w, 16, [90, 90, 96]);
  rect(x, y + h - 9, w, 2, WHITE);
  // Runner stick figure, mid-stride, larger.
  const cx = x + Math.floor(w / 2);
  const hy = y + 16;
  circle(cx, hy, 9, INK);
  line(cx, hy + 9, cx + 2, hy + 30, INK);
  line(cx + 2, hy + 15, cx - 14, hy + 8, INK);
  line(cx + 2, hy + 15, cx + 16, hy + 22, INK);
  line(cx + 2, hy + 30, cx - 14, hy + 50, INK);
  line(cx + 2, hy + 30, cx + 18, hy + 44, INK);
  // Bib number.
  rect(cx - 5, hy + 17, 14, 9, WHITE);
  drawText(cx - 3, hy + 18, "6", 1, RED);
  // Finish flag.
  vline(x + w - 34, y + 10, h - 26, INK, 3);
  triangle(x + w - 34, y + 10, x + w - 12, y + 16, x + w - 34, y + 22, RED);
}

// ---------------------------------------------------------------- page
fill(PAPER);
// Outer frame.
rect(14, 14, W - 28, H - 28, INK);
rect(18, 18, W - 36, H - 36, PAPER);

// Masthead.
drawTextCentered(512, 34, "THE WORLD IN ONE DAY", 2, INK);
drawTextCentered(512, 62, "6 DECEMBER 2026", 5, INK);
hline(30, 108, W - 60, GOLD, 4);
hline(30, 116, W - 60, INK, 2);
drawTextCentered(512, 126, "SUNDAY EDITION - SIX STORIES THAT SHAPED THE DAY", 2, NAVY);

// Lead story: The Gambia.
const LX = 30;
const LY = 152;
const LW = W - 60;
const LH = 268;
rect(LX, LY, LW, LH, INK);
rect(LX + 2, LY + 2, LW - 4, LH - 4, LEAD_BG);
drawText(LX + 18, LY + 16, "THE GAMBIA - ELECTION", 2, RED);
drawText(LX + 18, LY + 42, "GAMBIA AWAITS", 4, INK);
drawText(LX + 18, LY + 82, "ITS VERDICT", 4, INK);
drawWrapped(
  LX + 18,
  LY + 132,
  "VOTERS CAST MARBLES INTO DRUMS ON SATURDAY. RESULTS DUE TONIGHT: BARROW FAVOURED FOR A THIRD TERM AS 1.1 MILLION VOTERS CHOSE AMONG SEVEN CANDIDATES.",
  2,
  560,
  INK,
);
drawText(LX + 18, LY + 236, "SOURCE: REUTERS - 6 DECEMBER 2026", 2, GREY);
drawDrums(LX + 620, LY + 30, 320, 200);

// Grid of six smaller stories.
interface Story {
  tag: string;
  tagColor: RGB;
  headline: string;
  detail: string;
  source: string;
  art: (x: number, y: number, w: number, h: number) => void;
}
const STORIES: Story[] = [
  {
    tag: "FORMULA 1 - SPORT",
    tagColor: RED,
    headline: "ABU DHABI FINALE TODAY",
    detail:
      "F1 ENDS ITS SEASON AT YAS MARINA. ANTONELLI ALREADY CROWNED YOUNGEST CHAMPION; VERSTAPPEN CHASES THE WIN.",
    source: "RADIO TIMES - 6 DEC 2026",
    art: drawRaceCar,
  },
  {
    tag: "MOTORSPORT - JAKARTA",
    tagColor: NAVY,
    headline: "JAKARTA'S RALLYCROSS FINALE",
    detail:
      "FIRST FIA RALLYCROSS WORLD CUP ENDS TODAY AT ANCOL. HOME DRIVERS BACKED BY 25,000 FANS A DAY.",
    source: "FIA - 6 DEC 2026",
    art: drawRallyCar,
  },
  {
    tag: "MUSIC - JAKARTA",
    tagColor: RED,
    headline: "5SOS BACK IN JAKARTA",
    detail:
      "ENCORE SHOW TONIGHT AT INDONESIA ARENA. REALITY CLUB OPENS AFTER A TEN-YEAR WAIT FOR THE BAND'S RETURN.",
    source: "TODAY STAGE - 6 DEC 2026",
    art: drawStage,
  },
  {
    tag: "WEATHER - UNITED STATES",
    tagColor: NAVY,
    headline: "STORMS HIT MISSISSIPPI",
    detail:
      "STRONG TORNADOES AND 70 MPH GUSTS FORECAST FOR SUNDAY. NATIONAL WEATHER SERVICE PUTS THE STATE ON ENHANCED RISK.",
    source: "CLARION LEDGER - 6 DEC 2026",
    art: drawStorm,
  },
  {
    tag: "SPACE - LAUNCH",
    tagColor: NAVY,
    headline: "SPACEX LAUNCH SLIPS",
    detail:
      "FALCON 9 CARRYING 32 EUTELSAT SATELLITES PUSHED FROM SUNDAY TO MONDAY, 7:50 AM PT FROM VANDENBERG.",
    source: "DESERT SUN - 6 DEC 2026",
    art: drawRocket,
  },
  {
    tag: "SPORT - JAKARTA",
    tagColor: GREEN,
    headline: "14,000 RUN IN JAKARTA",
    detail:
      "PERTAMINA ECO RUNFEST, 13TH EDITION, FILLS GELORA BUNG KARNO AT DAWN. HALF MARATHON FLAGGED OFF AT 4:50 AM.",
    source: "WORLD ATHLETICS - 6 DEC 2026",
    art: drawRunner,
  },
];

const GX = 30;
const GY = 436;
const CW = 312;
const CH = 236;
const GAP = 14;
for (let i = 0; i < STORIES.length; i++) {
  const s = STORIES[i];
  const col = i % 3;
  const row = Math.floor(i / 3);
  const x = GX + col * (CW + GAP);
  const y = GY + row * (CH + GAP);
  rect(x, y, CW, CH, INK);
  rect(x + 2, y + 2, CW - 4, CH - 4, CARD);
  // Tag band.
  rect(x + 2, y + 2, CW - 4, 24, s.tagColor);
  drawText(x + 10, y + 8, s.tag, 1, WHITE);
  // Headline (up to 2 lines).
  const headLines = wrap(s.headline, 2, CW - 20);
  for (let li = 0; li < headLines.length; li++) {
    drawText(x + 10, y + 34 + li * 20, headLines[li], 2, INK);
  }
  // Pictogram band.
  const artY = y + 34 + headLines.length * 20 + 6;
  const artH = 62;
  s.art(x + 10, artY, CW - 20, artH);
  // Thin frame outline around the scene.
  hline(x + 10, artY, CW - 20, INK, 2);
  hline(x + 10, artY + artH - 2, CW - 20, INK, 2);
  vline(x + 10, artY, artH, INK, 2);
  vline(x + CW - 12, artY, artH, INK, 2);
  // Detail text.
  const detY = artY + artH + 8;
  const detLines = wrap(s.detail, 1, CW - 20);
  for (let li = 0; li < Math.min(detLines.length, 4); li++) {
    drawText(x + 10, detY + li * 10, detLines[li], 1, INK);
  }
  // Source line.
  drawText(x + 10, y + CH - 20, s.source, 1, GREY);
}

// Ticker band.
const TY = 934;
rect(30, TY, W - 60, 30, INK);
drawText(40, TY + 9, "ALSO TODAY: GUKESH DRAWS GAME 8 AT THE WORLD CHESS CHAMPIONSHIP - MODI MEETS POLICE CHIEFS IN TIRUPATI", 1, WHITE);

// Footer.
drawTextCentered(512, 978, "COMPILED FROM WORLD NEWS REPORTS - SUNDAY 6 DECEMBER 2026", 2, GREY);

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
}
const idat = deflateSync(raw, { level: 9 });
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // colour type RGB
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", idat),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, "entry.png");
writeFileSync(outPath, png);
chmodSync(outPath, 0o644);
const sha = createHash("sha256").update(png).digest("hex");
console.log(`wrote ${outPath} ${png.length} bytes sha256=${sha}`);
